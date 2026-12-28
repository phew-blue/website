import type { Bar, ClockDetails, CountdownDetails, FormRequest, IdentDetails, JobRequest, Kind, LogoSize, Options, Output } from "./types"
import { plural } from "./when"

/*
 * What each kind of video is made from: what its form starts with, whether it
 * can be sent, and the request itself.
 */

/** What the forms hold. A length may be as typed, so half a number is kept as it is. */
export interface Forms {
  ident: {
    name: string
    say: string
    tracks: number
    /** #rrggbb, or empty for none picked. */
    colour: string
    logoSize: LogoSize
    logoPos: NonNullable<IdentDetails["logoPos"]>
  }
  clock: {
    seconds: number | string
    bars: boolean
    barsSeconds: number | string
    flash: boolean
    id: string
    title: string
    episode: string
    version: string
    /** Which part it is, and how many there are, as typed. */
    part: string
    parts: string
    /** Whether to make all of them. Counts only from two. */
    allParts: boolean
    logoSize: LogoSize
    logoPos: NonNullable<ClockDetails["logoPos"]>
  }
  countdown: {
    mode: CountdownDetails["mode"]
    seconds: number | string
    until: string
    title: string
    look: string
    bar: Bar
    logoSize: LogoSize
  }
}

const DEFAULTS: Forms = {
  ident: { name: "A", say: "", tracks: 8, colour: "", logoSize: "m", logoPos: "right" },
  clock: {
    seconds: 30,
    bars: false,
    barsSeconds: 20, // what broadcasters ask for
    flash: true,
    id: "",
    title: "",
    episode: "",
    version: "",
    part: "",
    parts: "",
    allParts: false,
    logoSize: "m",
    logoPos: "below",
  },
  countdown: { mode: "length", seconds: 300, until: "", title: "", look: "numbers", bar: "drain", logoSize: "m" },
}

export const defaults = <K extends Kind>(kind: K): Forms[K] => ({ ...DEFAULTS[kind] })

/** HH:MM */
export const isTime = (v: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/**
 * A form as it was remembered on the device. Whatever is missing, broken or no
 * longer offered is the default.
 */
export function restore<K extends Kind>(kind: K, saved: unknown, options: Options): Forms[K] {
  const form: Record<string, unknown> = defaults(kind)
  const old = (saved ?? {}) as Record<string, unknown>
  const oneOf = (...values: string[]) => (v: unknown) => values.includes(v as string)
  const [fewest, most] = options.limits.tracks
  const offered: Record<string, (v: unknown) => boolean> = {
    name: (v) => typeof v === "string" && v.trim() !== "",
    tracks: (v) => Number.isInteger(v) && (v as number) >= fewest && (v as number) <= most,
    colour: oneOf("", ...options.colours.map((c) => c.hex)),
    look: oneOf(...options.looks.map((l) => l.id)),
    bar: oneOf("drain", "fill"),
    logoSize: oneOf("s", "m", "l", "none"),
    logoPos: kind === "clock" ? oneOf("above", "below") : oneOf("left", "middle", "right"),
    mode: oneOf("length", "time"),
    seconds: (v) => typeof v === "number" || typeof v === "string",
    barsSeconds: (v) => typeof v === "number" || typeof v === "string",
  }
  for (const key of Object.keys(form)) {
    const ok = offered[key] ?? ((v: unknown) => typeof v === typeof form[key])
    if (ok(old[key])) form[key] = old[key]
  }
  return form as Forms[K]
}

const OTHER_NAMES = new Map([
  ["yellow", "Gold"],
  ["amber", "Gold"],
  ["purple", "Violet"],
  ["gray", "Grey"],
  ["silver", "Grey"],
  ["cyan", "Aqua"],
  ["magenta", "Pink"],
])
/** Colours for A, B, C and so on, far apart for neighbours. */
const BY_LETTER = [
  "Blue", "Gold", "Coral", "Aqua", "Violet", "Orange", "Green", "Pink", "Sky", "Red", "Lime", "Indigo", "Teal",
]

/**
 * The colour (#rrggbb) for an ident's name: one it mentions, or else one for
 * its last letter, so CAM A and CAM B differ.
 */
export function autoColour(name: string, colours: Options["colours"]): string {
  const words = name.trim().toLowerCase().split(/\s+/)
  const find = (id: string | undefined) => colours.find((c) => c.id === id)
  const mentioned = colours.find((c) => words.includes(c.id.toLowerCase()))
  const other = words.map((w) => OTHER_NAMES.get(w)).find(Boolean)
  const letter = name.toLowerCase().match(/[a-z](?=[^a-z]*$)/)?.[0] ?? "a"
  const byLetter = BY_LETTER[(letter.charCodeAt(0) - "a".charCodeAt(0)) % BY_LETTER.length]
  return (mentioned ?? find(other ?? byLetter) ?? colours[0]).hex
}

/** The longest each text may be, in characters. */
const LONGEST: Record<Kind, Record<string, number>> = {
  ident: { name: 24, say: 60 },
  clock: { id: 40, title: 80, episode: 80, version: 60 },
  countdown: { title: 80 },
}

/** The first thing wrong with a request, or null. */
export function check(req: FormRequest, options: Options): { field: string; message: string } | null {
  const problem = (field: string, message: string) => ({ field, message })
  const within = (v: number | undefined, [min, max]: [number, number]) =>
    v === undefined || (Number.isInteger(v) && v >= min && v <= max)
  const { limits } = options

  if (req.kind === "ident" && !req.details.name.trim()) return problem("details.name", "Type a name first.")
  const texts = req.details as Record<string, unknown>
  for (const [key, most] of Object.entries(LONGEST[req.kind])) {
    if ([...String(texts[key] ?? "").trim()].length > most) return problem(`details.${key}`, `Use at most ${most} characters.`)
  }

  switch (req.kind) {
    case "ident": {
      const [min, max] = limits.tracks
      if (!within(req.details.tracks, limits.tracks)) return problem("details.tracks", `Between ${min} and ${max} tracks.`)
      break
    }
    case "clock": {
      const [min, max] = limits.clockSeconds
      if (!within(req.details.seconds, limits.clockSeconds)) {
        return problem("details.seconds", `Between ${min} and ${max} seconds.`)
      }
      const [shortest, longest] = limits.barsSeconds
      if (!within(req.details.barsSeconds, limits.barsSeconds)) {
        return problem("details.barsSeconds", `Between ${shortest} and ${longest} seconds.`)
      }
      if (!within(req.parts, limits.parts)) return problem("parts", betweenParts(limits.parts))
      const wrong = req.details.part !== undefined && wrongPart(req.details.part, limits.parts)
      if (wrong) return problem("details.part", wrong)
      break
    }
    case "countdown": {
      const [min, max] = limits.countdownSeconds
      if (!within(req.details.seconds, limits.countdownSeconds)) {
        // How long before a time is asked for in whole minutes.
        const range = req.details.mode === "time"
          ? `${Math.ceil(min / 60)} and ${plural(Math.floor(max / 60), "minute")}`
          : `${length(min)} and ${length(max)}`
        return problem("details.seconds", `Between ${range}.`)
      }
      if (req.details.mode === "time" && !isTime(req.details.until ?? "")) {
        return problem("details.until", "Pick the time to count down to.")
      }
    }
  }

  const { tc, rate } = req.output
  const tb = options.rates.find((r) => r.id === rate)?.tb ?? 0
  if (tc && !isTimecode(tc, tb)) {
    return problem("output.tc", `Type the timecode like 10:00:00:00, with frames below ${tb}.`)
  }
  return null
}

const betweenParts = ([min, max]: [number, number]) => `Between ${min} and ${max} parts.`

/** What is wrong with a part like "1 of 3", if anything. */
function wrongPart(line: string, limits: [number, number]): string | undefined {
  const [min, max] = limits
  const typed = /^(.*) of (.*)$/.exec(line)?.slice(1) ?? [line, ""]
  if (typed.includes("")) return "Fill in both boxes."
  const [part, parts] = typed.map(whole)
  if (!(part >= min && parts >= min && parts <= max)) return betweenParts(limits)
  if (part > parts) return parts === 1 ? "There is only 1 part." : `There are only ${parts} parts.`
}

/** 5 seconds, 60 minutes */
const length = (seconds: number) => (seconds % 60 ? plural(seconds, "second") : plural(seconds / 60, "minute"))

function isTimecode(tc: string, tb: number): boolean {
  const m = /^(\d\d):(\d\d):(\d\d):(\d\d)$/.exec(tc)
  if (!m) return false
  const [h, min, s, f] = m.slice(1).map(Number)
  return h < 24 && min < 60 && s < 60 && f < tb
}

/** Text to send: trimmed, and left out altogether if nothing remains. */
const text = <K extends string>(key: K, value: string | undefined): { [P in K]?: string } =>
  value?.trim() ? ({ [key]: value.trim() } as { [P in K]?: string }) : {}

/** The number typed. Anything else is NaN, for check to refuse. */
export const whole = (v: number | string) => (typeof v === "number" ? v : /^\s*\d+\s*$/.test(v) ? Number(v) : NaN)

/** Whether a clock is for every part of its programme. */
const isForAll = (f: Forms["clock"]) => f.allParts && whole(f.parts) >= 2

/** "1 of 3", or what there is of it while the boxes are half filled in, for check to refuse. */
function partLine({ part, parts }: Forms["clock"]): string {
  const typed = [part, parts].map((s) => (Number.isNaN(whole(s)) ? s.trim() : String(whole(s))))
  return typed.some(Boolean) ? typed.join(" of ") : ""
}

const toDetails = {
  ident: (f: Forms["ident"]): IdentDetails => ({
    name: f.name.trim(),
    ...text("say", f.say),
    tracks: f.tracks,
    ...text("colour", f.colour),
    logoSize: f.logoSize,
    logoPos: f.logoPos,
  }),
  clock: (f: Forms["clock"]): ClockDetails => ({
    seconds: whole(f.seconds),
    bars: f.bars,
    ...(f.bars ? { barsSeconds: whole(f.barsSeconds) } : {}),
    flash: f.flash,
    ...text("id", f.id),
    ...text("title", f.title),
    ...text("episode", f.episode),
    ...text("version", f.version),
    // Not trimmed: that would hide an empty box.
    ...(!isForAll(f) && partLine(f) ? { part: partLine(f) } : {}),
    logoSize: f.logoSize,
    logoPos: f.logoPos,
  }),
  countdown: (f: Forms["countdown"]): CountdownDetails => ({
    mode: f.mode,
    seconds: whole(f.seconds),
    ...(f.mode === "time" ? text("until", f.until) : {}),
    ...text("title", f.title),
    look: f.look,
    ...(f.look === "bar" ? { bar: f.bar } : {}),
    logoSize: f.logoSize,
  }),
}

/** What to ask the service for. The service refuses fields it doesn't know, so only its own are sent. */
export function toRequest<K extends Kind>(kind: K, form: Forms[K], output: Output): FormRequest {
  const { size, rate, codec, wrap, channels, layout, bits, level } = output
  const details = (toDetails[kind] as (f: Forms[K]) => JobRequest["details"])(form)
  // To a time, the service works the timecode out from the time.
  const toTime = "mode" in details && details.mode === "time"
  return {
    kind,
    details,
    output: { size, rate, codec, wrap, channels, layout, bits, level, ...(toTime ? {} : text("tc", output.tc)) },
    ...("allParts" in form && isForAll(form) ? { parts: whole(form.parts) } : {}),
  } as FormRequest
}

/** What to draw of a request: the first part of a set, and a part only once it is right. */
export function toDraw({ parts, ...req }: FormRequest, options: Options): JobRequest {
  if (req.kind !== "clock") return req
  const { part = parts && `1 of ${parts}`, ...details } = req.details
  return { ...req, details: { ...details, ...(part && !wrongPart(part, options.limits.parts) ? { part } : {}) } }
}

/**
 * The address part that asks for a video's sound: only what changes the sound,
 * so that no title ends up in an address. base64url of JSON.
 */
export function soundSpec(req: JobRequest): string {
  const { rate, level } = req.output
  let spec: object
  switch (req.kind) {
    case "ident": {
      const { name, say, tracks } = req.details
      spec = { kind: req.kind, name, say, tracks, rate, level }
      break
    }
    case "clock": {
      const { seconds, bars, barsSeconds, flash } = req.details
      spec = { kind: req.kind, seconds, bars, barsSeconds, flash, rate, level }
      break
    }
    case "countdown":
      throw new Error("a countdown has no sound")
  }
  const utf8 = new TextEncoder().encode(JSON.stringify(spec))
  return btoa(String.fromCharCode(...utf8)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")
}
