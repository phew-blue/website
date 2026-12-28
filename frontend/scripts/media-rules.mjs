/*
 * What the stand-in service (media-stand-in.mjs) offers and accepts. Its
 * drawing page loads this file too, so both refuse the same things.
 *
 * Deliberately not built on lib/media: this is a second reading of the same
 * API, so that a mistake in either one shows.
 */

const range = { countdownSeconds: [5, 3600], clockSeconds: [10, 60], barsSeconds: [5, 120], tracks: [1, 16], parts: [1, 20] }

/** With what the service keeps to itself: fps, frames a second. */
const RATES = [
  { id: "50p", label: "50p", tb: 25, exact: true, fps: 50 },
  { id: "50i", label: "50i (25 frames, interlaced)", tb: 25, exact: true, fps: 25 },
  { id: "25p", label: "25p", tb: 25, exact: true, fps: 25 },
  { id: "59.94p", label: "59.94p", tb: 30, exact: false, fps: 60000 / 1001 },
  { id: "59.94i", label: "59.94i (29.97 frames, interlaced)", tb: 30, exact: false, fps: 30000 / 1001 },
  { id: "29.97p", label: "29.97p", tb: 30, exact: false, fps: 30000 / 1001 },
  { id: "60p", label: "60p", tb: 30, exact: true, fps: 60 },
  { id: "24p", label: "24p", tb: 24, exact: true, fps: 24 },
  { id: "23.98p", label: "23.98p", tb: 24, exact: false, fps: 24000 / 1001 },
]

/** With what the service keeps to itself: a short name, and Mb/s for 1080 at 25 frames (at any size and rate if fixed). */
const CODECS = [
  { id: "h264", label: "H.264 (small)", group: null, wraps: ["mp4"], quality: "standard", name: "H.264", mbps: 10 },
  { id: "proreslt", label: "ProRes 422 LT", group: null, wraps: ["mov"], maxChannels: 16, quality: "standard", name: "ProRes 422 LT", mbps: 85 },
  { id: "prores", label: "ProRes 422", group: null, wraps: ["mov"], maxChannels: 16, quality: "high", name: "ProRes 422", mbps: 122 },
  { id: "proreshq", label: "ProRes 422 HQ", group: null, wraps: ["mov"], maxChannels: 16, quality: "high", name: "ProRes 422 HQ", mbps: 184 },
  { id: "dnxhd36", label: "DNxHD 36 (offline, small)", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "low", name: "DNxHD 36", mbps: 36 },
  { id: "dnxhd", label: "DNxHD 120 / 145", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "standard", name: "DNxHD", mbps: 120 },
  { id: "dnxhdhq", label: "DNxHD 185 / 220", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "high", name: "DNxHD HQ", mbps: 185 },
  { id: "dnxhdx", label: "DNxHD 185x / 220x (10-bit)", group: "DNxHD", wraps: ["mxf", "mov"], maxChannels: 16, quality: "high", name: "DNxHD HQX", mbps: 185 },
  { id: "dnxhrlb", label: "DNxHR LB (low bandwidth)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "low", name: "DNxHR LB", mbps: 36 },
  { id: "dnxhrsq", label: "DNxHR SQ (standard)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "standard", name: "DNxHR SQ", mbps: 120 },
  { id: "dnxhr", label: "DNxHR HQ (high)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "high", name: "DNxHR HQ", mbps: 185 },
  { id: "dnxhrhqx", label: "DNxHR HQX (10-bit)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "high", name: "DNxHR HQX", mbps: 185 },
  { id: "dnxhr444", label: "DNxHR 444 (10-bit, largest)", group: "DNxHR", wraps: ["mov", "mxf"], maxChannels: 16, quality: "high", name: "DNxHR 444", mbps: 370 },
  { id: "xdcam", label: "XDCAM HD422, 50 Mb/s", group: null, wraps: ["mxf", "mov"], maxChannels: 8, quality: "high", name: "XDCAM HD422", mbps: 50, fixed: true },
  { id: "avci", label: "AVC-Intra 100", group: null, wraps: ["mxf"], maxChannels: 16, quality: "high", name: "AVC-Intra 100", mbps: 111, fixed: true },
]

const PRORES = ["proreslt", "prores", "proreshq"]
const DNXHD = ["dnxhd", "dnxhdhq", "dnxhdx"]
/** What comes in every size, at every rate that isn't interlaced. */
const ANY = ["h264", ...PRORES, "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"]
const HD = [...ANY, "dnxhd36", ...DNXHD]
const INTERLACED = [...PRORES, ...DNXHD, "xdcam", "avci"]
const HD_720 = [...ANY, ...DNXHD, "xdcam", "avci"]

/** The answer to GET /options. */
export const options = {
  version: "0.0.0-stand-in",
  sizes: [
    { id: "1080", label: "1920 × 1080 (HD)" },
    { id: "720", label: "1280 × 720 (HD)" },
    { id: "2160", label: "3840 × 2160 (UHD)" },
  ],
  rates: RATES.map(({ fps, ...rate }) => rate),
  codecs: CODECS.map(({ name, mbps, fixed, ...codec }) => codec),
  allowed: {
    "1080": {
      "50p": HD,
      "50i": INTERLACED,
      "25p": [...HD, "xdcam", "avci"],
      "59.94p": HD,
      "59.94i": INTERLACED,
      "29.97p": [...HD, "xdcam", "avci"].filter((id) => id !== "dnxhdx"),
      "60p": ANY,
      "24p": HD,
      "23.98p": HD,
    },
    "720": { "50p": HD_720, "25p": ANY, "59.94p": HD_720, "29.97p": ANY, "60p": ANY, "24p": ANY, "23.98p": ANY },
    "2160": { "50p": ANY, "25p": ANY, "59.94p": ANY, "29.97p": ANY, "60p": ANY, "24p": ANY, "23.98p": ANY },
  },
  presets: [
    {
      id: "phone",
      label: "Phone",
      output: { size: "1080", rate: "50p", codec: "h264", wrap: "mp4", channels: "2", layout: "one", bits: "16", level: "-18" },
    },
    {
      id: "hyperdeck",
      label: "HyperDeck",
      output: { size: "1080", rate: "50p", codec: "proreshq", wrap: "mov", channels: "auto", layout: "one", bits: "24", level: "-18" },
    },
    {
      id: "evs",
      label: "EVS",
      output: { size: "1080", rate: "50i", codec: "xdcam", wrap: "mxf", channels: "auto", layout: "split", bits: "24", level: "-18" },
    },
  ],
  looks: [
    { id: "numbers", label: "Numbers" },
    { id: "bar", label: "Bar" },
    { id: "face", label: "Clock face" },
  ],
  colours: [
    { id: "Red", hex: "#d03a3a" },
    { id: "Orange", hex: "#e8862e" },
    { id: "Gold", hex: "#e6b93c" },
    { id: "Lime", hex: "#9ccc3c" },
    { id: "Green", hex: "#3f9e54" },
    { id: "Teal", hex: "#23908a" },
    { id: "Aqua", hex: "#3cc4d4" },
    { id: "Sky", hex: "#6cb6f0" },
    { id: "Blue", hex: "#2f73d0" },
    { id: "Indigo", hex: "#4f4fc0" },
    { id: "Violet", hex: "#8a55c8" },
    { id: "Pink", hex: "#e070b0" },
    { id: "Coral", hex: "#f07a6a" },
    { id: "Grey", hex: "#8a929a" },
  ],
  limits: { waiting: 6, warnBytes: 10_000_000_000, ...range },
}

/* Each rule gives what is wrong with a value, or undefined. */

const text = (max) => (v) =>
  typeof v !== "string" ? "This has to be text." : [...v.trim()].length > max ? `Use at most ${max} characters.` : undefined
const whole = ([min, max]) => (v) =>
  Number.isInteger(v) && v >= min && v <= max ? undefined : `This has to be a whole number from ${min} to ${max}.`
const yesOrNo = (v) => (typeof v === "boolean" ? undefined : "This has to be true or false.")
const oneOf = (...values) => (v) => (values.includes(v) ? undefined : `This has to be one of: ${values.join(", ")}.`)
const like = (pattern, message) => (v) => (typeof v === "string" && pattern.test(v) ? undefined : message)
const listed = (items) => oneOf(...items.map((x) => x.id))

const logoSize = oneOf("s", "m", "l", "none")

const DETAILS = {
  ident: {
    name: text(24),
    say: text(60),
    tracks: whole(range.tracks),
    colour: like(/^#[0-9a-f]{6}$/i, "Type the colour like #0092ca."),
    logoSize,
    logoPos: oneOf("left", "middle", "right"),
  },
  clock: {
    seconds: whole(range.clockSeconds),
    bars: yesOrNo,
    barsSeconds: whole(range.barsSeconds),
    flash: yesOrNo,
    id: text(40),
    title: text(80),
    episode: text(80),
    version: text(60),
    part: text(40),
    logoSize,
    logoPos: oneOf("above", "below"),
  },
  countdown: {
    mode: oneOf("length", "time"),
    seconds: whole(range.countdownSeconds),
    until: like(/^([01]\d|2[0-3]):[0-5]\d$/, "Type the time like 19:30."),
    title: text(80),
    look: listed(options.looks),
    bar: oneOf("drain", "fill"),
    logoSize,
  },
}

const OUTPUT = {
  size: listed(options.sizes),
  rate: listed(options.rates),
  codec: listed(options.codecs),
  wrap: oneOf("mxf", "mov", "mp4"),
  channels: oneOf("auto", "2", "4", "8", "16"),
  layout: oneOf("one", "split"),
  bits: oneOf("16", "24"),
  level: oneOf("-18", "-20", "-24"),
}

/** The only fields that change the sound. */
const { rate, level } = OUTPUT
const { name, say, tracks } = DETAILS.ident
const { seconds, bars, barsSeconds, flash } = DETAILS.clock
const SOUND = { ident: { name, say, tracks, rate, level }, clock: { seconds, bars, barsSeconds, flash, rate, level } }

const problem = (field, message) => ({ field, message })
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v)

/** The first problem with the fields of an object, whose own name is where. */
function fieldsOf(where, value, rules, required) {
  const at = (key) => (where ? `${where}.${key}` : key)
  if (!isObject(value)) return problem(where, "This has to be an object.")
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(rules, key)) return problem(at(key), "There is no such field.")
  }
  for (const [key, rule] of Object.entries(rules)) {
    if (value[key] === undefined) {
      if (required.includes(key)) return problem(at(key), "This is missing.")
      continue
    }
    const wrong = rule(value[key])
    if (wrong) return problem(at(key), wrong)
  }
}

const anything = () => undefined
const NAMELESS = problem("details.name", "Type a name first.")

/** The first thing wrong with a request, as { field, message }, or undefined. A draft may lack its name. */
export function check(request, { draft = false } = {}) {
  const wrong =
    fieldsOf("", request, { kind: oneOf(...Object.keys(DETAILS)), details: anything, output: anything }, ["kind", "details", "output"]) ??
    fieldsOf("details", request.details, DETAILS[request.kind], request.kind === "countdown" ? ["mode", "seconds"] : []) ??
    fieldsOf("output", request.output, { ...OUTPUT, tc: text(11) }, Object.keys(OUTPUT))
  if (wrong) return wrong

  const { kind, details, output } = request
  if (kind === "ident" && !draft && !details.name?.trim()) return NAMELESS
  const toTime = details.mode === "time"
  if (kind === "countdown") {
    if (toTime && !details.until) return problem("details.until", "Say which time to count down to.")
    if (!toTime && details.until !== undefined) return problem("details.until", "Only a countdown to a time has one.")
  }

  const at = RATES.find((r) => r.id === output.rate)
  const codec = CODECS.find((c) => c.id === output.codec)
  if (toTime && !at.exact) return problem("output.rate", "A countdown to a time needs an exact rate, like 50i.")
  if (!options.allowed[output.size][output.rate]) return problem("output.rate", "That size doesn't come in that rate.")
  if (!options.allowed[output.size][output.rate].includes(codec.id)) {
    return problem("output.codec", "That codec doesn't come in that size and rate.")
  }
  if (!codec.wraps.includes(output.wrap)) return problem("output.wrap", "That codec doesn't come in that file type.")
  // An MP4 is always stereo, whatever is asked for.
  if (output.wrap !== "mp4") {
    const channels = channelsOf(request)
    if (channels > codec.maxChannels) return problem("output.channels", `That codec holds at most ${codec.maxChannels} channels.`)
    if (kind === "ident" && channels < tracksOf(details)) return problem("output.channels", "There are more tracks than channels.")
  }
  if (output.wrap === "mxf" && output.layout !== "split") return problem("output.layout", "An MXF is always split.")
  if (output.tc) {
    if (toTime) return problem("output.tc", "A countdown to a time works out its own timecode.")
    if (!/^([01]\d|2[0-3])(:[0-5]\d){2}:\d\d$/.test(output.tc) || Number(output.tc.slice(-2)) >= at.tb) {
      return problem("output.tc", `Type the timecode like 10:00:00:00, with frames below ${at.tb}.`)
    }
  }
}

/** The same for a set: a clock without a part, and how many parts to make of it. */
export function checkSet({ parts, ...clock }) {
  if (parts === undefined) return problem("parts", "This is missing.")
  if (clock.kind !== "clock") return problem("kind", "Only a clock comes in parts.")
  if (clock.details?.part !== undefined) return problem("details.part", "The parts of a set are numbered for you.")
  const wrong = whole([2, range.parts[1]])(parts)
  return wrong ? problem("parts", wrong) : check(clock)
}

/** The same for what GET /sound is asked. */
export function checkSound(spec) {
  if (!isObject(spec) || !Object.hasOwn(SOUND, spec.kind)) return problem("kind", "Only an ident or a clock has a sound to hear.")
  const { kind, ...fields } = spec
  const wrong = fieldsOf("", fields, SOUND[kind], ["rate", "level"])
  if (wrong) return wrong
  if (kind === "ident" && !fields.name?.trim()) return problem("name", NAMELESS.message)
}

/* What follows is about a request that passed. */

/** The request for each part of a set. */
export const partsOf = ({ parts, ...clock }) =>
  Array.from({ length: parts }, (_, i) => ({ ...clock, details: { ...clock.details, part: `${i + 1} of ${parts}` } }))

export const tracksOf = (details) => details.tracks ?? 8

/* How long things last, in seconds. */
/** An ident says each of its tracks in turn, then holds a tone. */
export const TRACK = 1.8
export const TONE = 5
/** The bars and tone before a clock, if it has any. */
export const barsOf = (details) => (details.bars ? (details.barsSeconds ?? 20) : 0)
/** The beep comes this long before a clock ends. */
export const BEEP = 3
/** A countdown stays on 0:00. */
const HOLD = 10

function channelsOf({ kind, details, output }) {
  if (output.wrap === "mp4") return 2
  if (output.channels !== "auto") return Number(output.channels)
  return { ident: tracksOf(details), clock: 4, countdown: 2 }[kind]
}

export const clockSeconds = (details) => details.seconds ?? 30

/** The length of the video in seconds. */
export function lengthOf({ kind, details }) {
  if (kind === "ident") return tracksOf(details) * TRACK + TONE
  return kind === "clock" ? clockSeconds(details) + barsOf(details) : details.seconds + HOLD
}

export const fpsOf = ({ output }) => RATES.find((r) => r.id === output.rate).fps

export const codecName = ({ output }) => CODECS.find((c) => c.id === output.codec).name

export function bytesOf(request) {
  const { size, codec, bits } = request.output
  const { mbps, fixed } = CODECS.find((c) => c.id === codec)
  const picture = mbps * 1e6 * (fixed ? 1 : { "720": 0.5, "1080": 1, "2160": 4 }[size] * (fpsOf(request) / 25))
  const sound = channelsOf(request) * 48_000 * Number(bits)
  return Math.round(((picture + sound) / 8) * lengthOf(request))
}

/** 0:05, 12:30, 1:00:00 */
export function clockText(seconds) {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  const two = (n) => String(n).padStart(2, "0")
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
