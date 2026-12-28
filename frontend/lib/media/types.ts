/*
 * What the video service at /media/api/v1 takes and answers. Shapes only.
 * Sizes, rates, codecs and the like are plain strings: the service's options
 * say which exist.
 */

export type Kind = "ident" | "clock" | "countdown"

/* What can be picked */

export interface Options {
  version: string
  sizes: { id: string; label: string }[]
  /** tb: timecode frames a second. exact: false can't count down to a time. */
  rates: { id: string; label: string; tb: number; exact: boolean }[]
  codecs: {
    id: string
    label: string
    group: string | null
    wraps: string[]
    /** Not there when a codec only makes MP4s, which are always stereo. */
    maxChannels?: number
    quality?: "low" | "standard" | "high"
  }[]
  /** allowed[size][rate]: the codecs that exist for that pair. */
  allowed: Record<string, Record<string, string[]>>
  presets: { id: string; label: string; output: Output }[]
  looks: { id: string; label: string }[]
  colours: { id: string; hex: string }[]
  limits: {
    waiting: number
    warnBytes: number
    countdownSeconds: [min: number, max: number]
    clockSeconds: [min: number, max: number]
    barsSeconds: [min: number, max: number]
    tracks: [min: number, max: number]
    /** How many parts a programme can have. */
    parts: [min: number, max: number]
  }
}

/** Every value is text, numbers included. */
export interface Output {
  size: string
  rate: string
  codec: string
  wrap: string
  /** "auto", "2", "4", "8" or "16" */
  channels: string
  layout: "one" | "split"
  /** "16" or "24" */
  bits: string
  /** dBFS: "-18", "-20" or "-24" */
  level: string
  /** HH:MM:SS:FF */
  tc?: string
}

/* Details, by kind */

export type LogoSize = "s" | "m" | "l" | "none"
export type Bar = "drain" | "fill"

export interface IdentDetails {
  name: string
  say?: string
  tracks?: number
  /** #rrggbb */
  colour?: string
  logoSize?: LogoSize
  logoPos?: "left" | "middle" | "right"
}

export interface ClockDetails {
  seconds?: number
  bars?: boolean
  /** How long the bars and tone last, before `seconds` begins. */
  barsSeconds?: number
  flash?: boolean
  id?: string
  title?: string
  episode?: string
  version?: string
  part?: string
  logoSize?: LogoSize
  logoPos?: "above" | "below"
}

export interface CountdownDetails {
  mode: "length" | "time"
  /** How long it runs, or how long before `until` it starts. */
  seconds: number
  /** HH:MM, for mode "time" only */
  until?: string
  title?: string
  look?: string
  /** For the look "bar" only: whether it empties or fills as the time passes. */
  bar?: Bar
  logoSize?: LogoSize
}

export type JobRequest =
  | { kind: "ident"; details: IdentDetails; output: Output }
  | { kind: "clock"; details: ClockDetails; output: Output }
  | { kind: "countdown"; details: CountdownDetails; output: Output }

/** What a form asks for: one video, or with `parts` a clock for each part of a programme, as one set. */
export type FormRequest = JobRequest & { parts?: number }

/* Answers */

export interface Estimate {
  bytes: number
  /** Rough time to make it, not counting the queue. */
  seconds: number
  warn: boolean
  fits: boolean
  /** HH:MM:SS, for a countdown to a time: when to start the file. */
  startAt: string | null
}

export type JobState = "waiting" | "sound" | "drawing" | "writing" | "preview" | "ready" | "failed"

export interface ApiErrorBody {
  error: { code: string; field?: string; message: string }
}

export interface Job {
  id: string
  kind: Kind
  title: string
  summary: string
  lane: "short" | "long"
  state: JobState
  /** Jobs ahead in the same lane while waiting, otherwise 0. */
  position: number
  /** 0 to 1 within the current state, or null. */
  progress: number | null
  createdAt: string
  finishedAt: string | null
  estimate: { bytes: number; seconds: number }
  startAt: string | null
  file: { name: string; bytes: number; url: string } | null
  preview: string | null
  error: ApiErrorBody["error"] | null
  /** The set it was made in, of `count` parts. Which one it is, "1 of 3", is in its request. */
  set: { id: string; count: number } | null
  request: JobRequest
}

export interface SetReply {
  id: string
  jobs: Job[]
}

export interface Cleared {
  title: string
  at: string
  reason: "count" | "age" | "space"
}

export interface JobsReply {
  jobs: Job[]
  cleared: Cleared[]
}

export interface Library {
  groups: {
    id: string
    title: string
    preview: string
    files: { machine: string; format: string; name: string; bytes: number; url: string }[]
  }[]
}
