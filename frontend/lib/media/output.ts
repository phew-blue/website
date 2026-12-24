import type { Kind, Options, Output } from "./types"

/*
 * Which file settings are possible. What exists comes from the service's
 * options; this only keeps a choice inside them.
 */

export interface Need {
  kind: Kind
  /** An ident's audio tracks. */
  tracks: number
  /** A countdown to a time of day, which needs an exact rate. */
  toTime: boolean
}

export interface Choice {
  value: string
  label: string
  disabled: boolean
}

type Codec = Options["codecs"][number]

const CHANNELS = ["auto", "2", "4", "8", "16"]
const LAYOUTS = ["one", "split"]
const BITS = ["16", "24"]
const LEVELS = ["-18", "-20", "-24"]
const WRAP_LABELS: Record<string, string> = {
  mov: "QuickTime (.mov)",
  mxf: "MXF (.mxf)",
  mp4: "MP4 (.mp4)",
}

/** An MP4 always holds a stereo mix, so tracks and channels don't matter to it. */
const isMix = (wrap: string) => wrap === "mp4"

/** How many channels a choice of channels comes to. */
function count(channels: string, need: Need): number {
  if (channels !== "auto") return Number(channels)
  return { ident: need.tracks, clock: 4, countdown: 2 }[need.kind]
}

function channelsFit(channels: string, codec: Codec | undefined, need: Need): boolean {
  const n = count(channels, need)
  return codec !== undefined && n <= codec.maxChannels && (need.kind !== "ident" || n >= need.tracks)
}

const wrapFits = (wrap: string, codec: Codec, need: Need) =>
  isMix(wrap) || CHANNELS.some((c) => channelsFit(c, codec, need))

/** Every combination that can be made, in the order of the options. */
function possible(options: Options, need: Need) {
  return options.sizes.flatMap(({ id: size }) =>
    options.rates
      .filter((r) => r.exact || !need.toTime)
      .flatMap(({ id: rate, tb }) =>
        options.codecs
          .filter((c) => options.allowed[size]?.[rate]?.includes(c.id))
          .flatMap((c) =>
            c.wraps.filter((w) => wrapFits(w, c, need)).map((wrap) => ({ size, rate, tb, codec: c.id, wrap })),
          ),
      ),
  )
}

/** False for settings kept from an older list of options, or half missing. */
function isKnown(o: Output, options: Options): boolean {
  const has = (list: { id: string }[], id: string) => list.some((x) => x.id === id)
  return (
    has(options.sizes, o.size) &&
    has(options.rates, o.rate) &&
    has(options.codecs, o.codec) &&
    options.codecs.some((c) => c.wraps.includes(o.wrap)) &&
    CHANNELS.includes(o.channels) &&
    LAYOUTS.includes(o.layout) &&
    BITS.includes(o.bits) &&
    LEVELS.includes(o.level)
  )
}

/**
 * The nearest settings that can be made. The size is the last to change, then
 * the rate, the codec and the file type; a new rate has the same timecode
 * frames if one does. Settings it doesn't know become the first preset's.
 */
export function settle(o: Output, options: Options, need: Need): Output {
  const start = isKnown(o, options) ? o : options.presets[0].output
  const tb = options.rates.find((r) => r.id === start.rate)?.tb
  let best: ReturnType<typeof possible>[number] | undefined
  let least = Infinity
  for (const p of possible(options, need)) {
    const change =
      (p.size !== start.size ? 16 : 0) +
      (p.rate !== start.rate ? 8 : 0) +
      (p.codec !== start.codec ? 4 : 0) +
      (p.tb !== tb ? 2 : 0) +
      (p.wrap !== start.wrap ? 1 : 0)
    if (change < least) [best, least] = [p, change]
  }
  if (!best) return start

  const { size, rate, codec, wrap } = best
  return {
    ...start,
    size,
    rate,
    codec,
    wrap,
    channels: isMix(wrap) ? start.channels : nearestChannels(start.channels, options.codecs.find((c) => c.id === codec), need),
    layout: wrap === "mxf" ? "split" : start.layout,
  }
}

function nearestChannels(channels: string, codec: Codec | undefined, need: Need): string {
  if (channelsFit(channels, codec, need)) return channels
  const away = (c: string) => Math.abs(count(c, need) - count(channels, need))
  return CHANNELS.filter((c) => channelsFit(c, codec, need)).reduce((a, b) => (away(b) < away(a) ? b : a))
}

/**
 * Every setting with what can't be picked marked: a rate by the size, a codec
 * by both, a file type and the channels by the codec. An MP4 has no channels
 * to choose.
 */
export function choices(o: Output, options: Options, need: Need) {
  const all = possible(options, need)
  const inSize = all.filter((p) => p.size === o.size)
  const inRate = inSize.filter((p) => p.rate === o.rate)
  const inCodec = inRate.filter((p) => p.codec === o.codec)
  const codec = options.codecs.find((c) => c.id === o.codec)
  const list = (items: { id: string; label: string }[], can: (id: string) => boolean): Choice[] =>
    items.map(({ id, label }) => ({ value: id, label, disabled: !can(id) }))
  const wraps = [...new Set(options.codecs.flatMap((c) => c.wraps))]
  return {
    sizes: list(options.sizes, (id) => all.some((p) => p.size === id)),
    rates: list(options.rates, (id) => inSize.some((p) => p.rate === id)),
    codecs: list(options.codecs, (id) => inRate.some((p) => p.codec === id)),
    wraps: list(
      wraps.map((id) => ({ id, label: WRAP_LABELS[id] ?? `.${id}` })),
      (id) => inCodec.some((p) => p.wrap === id),
    ),
    channels: isMix(o.wrap)
      ? []
      : list(
          CHANNELS.map((id) => ({ id, label: id === "auto" ? "Same as the tracks" : id })),
          (id) => channelsFit(id, codec, need),
        ),
  }
}

/** The preset these settings are, or null. The timecode isn't part of one. */
export function presetOf(o: Output, options: Options): string | null {
  const ignored = isMix(o.wrap) ? ["tc", "channels", "bits", "layout"] : ["tc"]
  const same = ({ output }: Options["presets"][number]) =>
    (Object.keys(output) as (keyof Output)[]).every((k) => ignored.includes(k) || output[k] === o[k])
  return options.presets.find(same)?.id ?? null
}

/** 1080 50i, XDCAM HD422, every track */
export function summary(o: Output, options: Options): string {
  // The start of the label, without its bit rate or remark.
  const codec = (options.codecs.find((c) => c.id === o.codec)?.label ?? o.codec).replace(/(,| \().*/, "")
  const sound = isMix(o.wrap) ? "stereo mix" : o.channels === "auto" ? "every track" : `${o.channels} channels`
  return `${o.size} ${o.rate}, ${codec}, ${sound}`
}
