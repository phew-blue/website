/*
 * A stand-in for the video service behind /media, to build and try the pages
 * without it. It serves the built pages and the service's API on one port, and
 * keeps its videos in memory. Every video and preview it gives is the same
 * small sample, whatever was asked for. A sound is tones, of the right length.
 * None of this is in the site.
 *
 *   pnpm build && pnpm run media [--port 7781] [--host 0.0.0.0] [--origin https://...]
 *
 * It listens on this machine only, unless --host says otherwise. --origin is
 * the address the browser sees, if something in front of it changes that.
 *
 * Add ?standin=<switch> to any address to try something out; it is kept in a
 * cookie until ?standin=off:
 *   signed-out  the login has run out
 *   down        there is no service
 *   slow        every answer takes three seconds
 *   nospace     there is no room for another video
 * ?standin=restart happens once: whatever wasn't finished has failed.
 *
 * The sample was made with ffmpeg:
 *   ffmpeg -f lavfi -i color=c=0x20262e:s=960x540:r=25:d=2 -f lavfi -i color=c=0x7fb0c8:s=96x96:r=25:d=2 \
 *     -f lavfi -i sine=f=440:r=44100:d=2 \
 *     -filter_complex "[0][1]overlay=x=(W-w)*t/2:y=(H-h)/2:shortest=1,format=yuv420p[v]" -map "[v]" -map 2:a \
 *     -af volume=0.3 -ac 2 -c:v libx264 -profile:v main -crf 32 -preset veryslow -c:a aac -b:a 32k \
 *     -movflags +faststart -fflags +bitexact -flags:v +bitexact -flags:a +bitexact media-sample.mp4
 */
import { createHash, randomBytes } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import { isIPv6 } from "node:net"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"
import { crc32 } from "node:zlib"

import {
  barsOf, BEEP, bytesOf, check, checkSet, checkSound, clockSeconds, clockText, codecName, lengthOf, options, partsOf, TRACK,
  tracksOf,
} from "./media-rules.mjs"

const API = "/media/api/v1"
const BODY_LIMIT = 10_000
const PRIVATE = "private, no-store"

const VIDEO = readFileSync(path.join(import.meta.dirname, "media-sample.mp4"))

/* Answers */

/** An error in the API's shape. Its message never repeats what was sent. */
class Refusal extends Error {
  constructor(status, code, message, field) {
    super(message)
    this.status = status
    this.body = { error: { code, ...(field && { field }), message } }
  }
}
const notFound = () => new Refusal(404, "not_found", "There is no such video or file.")
const invalid = ({ field, message }) => new Refusal(400, "invalid", message, field)

function send(res, status, headers, body = "") {
  res.writeHead(status, { "Content-Length": Buffer.byteLength(body), ...headers })
  res.end(body)
}
const sendJSON = (res, status, body, cache = PRIVATE) =>
  send(res, status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache }, JSON.stringify(body))

/** Sends a file, or the one part of it that was asked for. */
function sendFile(req, res, data, headers) {
  const etag = `"${createHash("sha256").update(data).digest("hex").slice(0, 24)}"`
  const all = { "Accept-Ranges": "bytes", ETag: etag, "Cache-Control": PRIVATE, ...headers }
  // A part of another version is no use, so then the whole file is sent.
  const same = [undefined, etag].includes(req.headers["if-range"])
  const range = req.method === "GET" && same ? partOf(req.headers.range, data.length) : null
  if (range === null) return send(res, 200, all, data)
  if (range.from >= data.length || range.to < range.from) {
    return send(res, 416, { ...all, "Content-Range": `bytes */${data.length}` })
  }
  const { from, to } = range
  send(res, 206, { ...all, "Content-Range": `bytes ${from}-${to}/${data.length}` }, data.subarray(from, to + 1))
}

/** The first and last byte a Range asks for, or null for one to ignore: none, several, or nonsense. */
function partOf(header, length) {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? "") ?? []
  if (!first && !last) return null
  if (!first) return { from: Math.max(0, length - Number(last)), to: length - 1 }
  if (last && Number(last) < Number(first)) return null
  return { from: Number(first), to: last ? Math.min(Number(last), length - 1) : length - 1 }
}

/* The videos */

const SECOND = 1000
const DAY = 24 * 3600 * SECOND
/** How long a new job waits, even with nothing ahead of it. */
const PICK_UP = 1 * SECOND
/** Then the states it goes through, with how long each takes. */
const STATES = [["sound", 2], ["drawing", 3], ["writing", 2], ["preview", 2]]
const MAKING = STATES.reduce((sum, [, seconds]) => sum + seconds, 0) * SECOND

const VOLUME = 400e9
/** The room jobs take, going by the estimates and not by the samples that are really sent. */
const roomFor = (jobs) => jobs.reduce((sum, j) => sum + (j.interrupted ? 0 : j.bytes), 0)
const KEEP = { count: 15, age: 30 * DAY, space: 200e9 }
const CLEARED_FOR = 7 * DAY

/**
 * The jobs, moved on by the clock. Nothing runs in between: each call first
 * works out what has happened since the last one.
 */
class Jobs {
  #now
  /** Newest first. */
  #jobs = []
  #cleared = []
  /** When each lane last came free. */
  #free = { short: 0, long: 0 }

  constructor(now) {
    this.#now = now
  }

  #moveOn() {
    const now = this.#now()
    for (const lane of ["short", "long"]) {
      for (const job of this.#unfinished(lane)) {
        job.startedAt ??= Math.max(job.createdAt + PICK_UP, this.#free[lane])
        if (job.startedAt + MAKING > now) {
          if (job.startedAt > now) job.startedAt = null
          break
        }
        job.finishedAt = this.#free[lane] = job.startedAt + MAKING
      }
    }
    this.#clearUp(now)
  }

  /** Oldest first. */
  #unfinished = (lane) => this.#jobs.filter((j) => j.lane === lane && j.finishedAt === null).reverse()

  /** The jobs, with those of a set together: they wait, are kept and are cleared as one. Newest first. */
  #entries() {
    const entries = new Map()
    for (const job of this.#jobs) {
      const key = job.set?.id ?? job.id
      entries.set(key, [...(entries.get(key) ?? []), job])
    }
    return [...entries.values()]
  }

  #clearUp(now) {
    const finished = this.#entries().filter((jobs) => jobs.every((j) => j.finishedAt !== null))
    const clear = (reason) => {
      const jobs = finished.pop()
      this.#jobs = this.#jobs.filter((j) => !jobs.includes(j))
      this.#cleared.unshift({ title: jobs[0].title, at: now, reason })
    }
    while (finished.length && now - Math.max(...finished.at(-1).map((j) => j.finishedAt)) > KEEP.age) clear("age")
    while (finished.length > KEEP.count) clear("count")
    // One bigger than that on its own may stay.
    while (finished.length > 1 && roomFor(finished.flat()) > KEEP.space) clear("space")
    this.#cleared = this.#cleared.filter((c) => now - c.at <= CLEARED_FOR)
  }

  #find(id) {
    this.#moveOn()
    const job = this.#jobs.find((j) => j.id === id)
    if (!job) throw notFound()
    return job
  }

  /** What there is of a set, part 1 first. */
  #findSet(id) {
    this.#moveOn()
    const jobs = this.#jobs.filter((j) => j.set?.id === id)
    if (!jobs.length) throw notFound()
    return jobs.sort((a, b) => parseInt(a.request.details.part) - parseInt(b.request.details.part))
  }

  list() {
    this.#moveOn()
    return {
      jobs: this.#jobs.map((j) => this.#show(j)),
      cleared: this.#cleared.map(({ title, at, reason }) => ({ title, at: date(at), reason })),
    }
  }

  get = (id) => this.#show(this.#find(id))
  getSet = (id) => this.#findSet(id).map((j) => this.#show(j))

  fits(bytes) {
    this.#moveOn()
    return bytes * 1.1 <= VOLUME - roomFor(this.#jobs)
  }

  add(request) {
    this.#queue()
    return this.#show(this.#put(request))
  }

  /** Adds a job for each part of a set. */
  addSet(request) {
    this.#queue()
    const set = { id: newId(), count: request.parts }
    const jobs = partsOf(request).map((part) => this.#put(part, set))
    return { id: set.id, jobs: jobs.map((j) => this.#show(j)) }
  }

  /** Adds a job in the place of the part of a set that failed. */
  addAgain(request, id) {
    const jobs = this.#findSet(id)
    const failed = jobs.find((j) => j.interrupted && j.request.details.part === request.details.part)
    if (!failed) throw invalid({ field: "set", message: "That part of the set hasn't failed." })
    if (!jobs.some(isWaiting)) this.#queue()
    this.#drop(failed)
    return this.#show(this.#put(request, failed.set))
  }

  /** Refuses one more when enough are waiting. */
  #queue() {
    this.#moveOn()
    if (this.#entries().filter((jobs) => jobs.some(isWaiting)).length >= options.limits.waiting) {
      throw new Refusal(429, "queue_full", "Six videos are already waiting. Try again when one is done.")
    }
  }

  #put(request, set = null) {
    const { kind, details } = request
    const job = {
      id: newId(),
      set,
      request,
      title: titleOf(request),
      lane: kind === "countdown" && details.seconds > 300 ? "long" : "short",
      bytes: bytesOf(request),
      createdAt: this.#now(),
      startedAt: null,
      finishedAt: null,
      interrupted: false,
    }
    this.#jobs.unshift(job)
    return job
  }

  remove = (id) => this.#drop(this.#find(id))
  removeSet = (id) => this.#findSet(id).forEach((j) => this.#drop(j))

  #drop(job) {
    if (job.finishedAt === null && job.startedAt !== null) this.#free[job.lane] = this.#now()
    this.#jobs.splice(this.#jobs.indexOf(job), 1)
  }

  /** The service was started again: what wasn't finished never will be. */
  restart() {
    this.#moveOn()
    for (const job of this.#jobs.filter((j) => j.finishedAt === null)) {
      job.finishedAt = this.#free[job.lane] = this.#now()
      job.interrupted = true
    }
  }

  #state(job) {
    if (job.finishedAt !== null) return { state: job.interrupted ? "failed" : "ready", progress: null }
    if (job.startedAt === null) return { state: "waiting", progress: null }
    let past = (this.#now() - job.startedAt) / SECOND
    for (const [state, seconds] of STATES) {
      if (past < seconds) return { state, progress: state === "sound" ? spoken(job.request, past / seconds) : past / seconds }
      past -= seconds
    }
  }

  /** How many are ahead of a waiting job in its lane. The one being made counts, and as one even before it has begun. */
  #ahead(job) {
    const lane = this.#unfinished(job.lane)
    return lane.indexOf(job) + (lane[0].startedAt === null ? 1 : 0)
  }

  /** A job as the API gives it. */
  #show(job) {
    const { id, set, request, title, lane, bytes, createdAt, finishedAt, interrupted } = job
    const { state, progress } = this.#state(job)
    const url = `${API}/jobs/${id}`
    const ready = state === "ready"
    return {
      id,
      kind: request.kind,
      title,
      summary: summaryOf(request),
      lane,
      state,
      position: state === "waiting" ? this.#ahead(job) : 0,
      progress,
      createdAt: date(createdAt),
      finishedAt: finishedAt === null ? null : date(finishedAt),
      estimate: { bytes, seconds: secondsToMake(request) },
      startAt: startOf(request),
      file: ready ? { name: fileName(request), bytes: VIDEO.length, url: `${url}/file` } : null,
      preview: ready ? `${url}/preview` : null,
      error: interrupted ? { code: "interrupted", message: "The service was restarted before this was finished." } : null,
      set,
      request,
    }
  }
}

const newId = () => randomBytes(8).toString("hex")
const isWaiting = (job) => job.finishedAt === null && job.startedAt === null

/** How much of a sound is made: an ident's goes up with each track that is spoken, the others are there at once. */
const spoken = ({ kind, details }, part) =>
  kind === "ident" ? Math.floor(part * tracksOf(details)) / tracksOf(details) : null

const date = (ms) => new Date(ms).toISOString().replace(/\.\d+/, "")

const titleOf = ({ kind, details }) =>
  (kind === "ident" ? details.name : details.title || details.id || "").trim() || (kind === "clock" ? "Clock" : "Countdown")

function summaryOf(request) {
  const { kind, details, output } = request
  const about = {
    ident: () => (tracksOf(details) === 1 ? "1 track" : `${tracksOf(details)} tracks`),
    clock: () => `${clockSeconds(details)} seconds`,
    countdown: () => {
      const look = options.looks.find((l) => l.id === (details.look ?? "numbers")).label.toLowerCase()
      const fills = look === "bar" && details.bar === "fill" ? " that fills" : ""
      return `${look}${fills}, ${details.until ? `to ${details.until}` : clockText(details.seconds)}`
    },
  }
  return `${output.size} ${output.rate}, ${codecName(request)}, ${about[kind]()}`
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

/** The name of a job's file, or of a ZIP of several. */
function fileName(request, { part = request.details.part && `part ${request.details.part}`, end = request.output.wrap } = {}) {
  const { size, rate, codec } = request.output
  return `${[slug(titleOf(request)) || request.kind, slug(part ?? ""), slug(`${size} ${rate} ${codec}`)].filter(Boolean).join("-")}.${end}`
}

const sum = (numbers) => numbers.reduce((a, b) => a + b, 0)

/** A made-up figure for a real service. Here it takes about ten seconds. */
const secondsToMake = (request) => Math.round(15 + lengthOf(request) * 0.23)

/** When to start a countdown to a time, which may be the day before. */
function startOf({ details: { until, seconds } }) {
  if (!until) return null
  const [h, m] = until.split(":").map(Number)
  return new Date(DAY + (h * 3600 + m * 60 - seconds) * SECOND).toISOString().slice(11, 19)
}

/* The ready-made checks */

const LIBRARY = [
  ["ring", "Ring", [["EVS", "1080i50, XDCAM HD422", "1080-50i-xdcam.mxf"], ["Phone", "1080p50, H.264", "1080-50p-h264.mp4"]]],
  ["flash", "Flash and beep", [["EVS", "1080i50, DNxHD 185", "1080-50i-dnxhd185.mxf"], ["Edit", "1080p25, ProRes 422", "1080-25p-prores.mov"]]],
].map(([id, title, files]) => ({
  id,
  title,
  preview: `${API}/library/${id}/preview`,
  files: files.map(([machine, format, end]) => {
    const name = `stand-in-sync-${id}-${end}`
    return { machine, format, name, bytes: VIDEO.length, url: `${API}/library/${name}` }
  }),
}))

/** The sample, named after what was asked for. Only what is inside gives it away. */
const sendVideo = (req, res, name) =>
  sendFile(req, res, VIDEO, {
    "Content-Type": { ".mxf": "application/mxf", ".mov": "video/quicktime", ".mp4": "video/mp4" }[path.extname(name)],
    "Content-Disposition": `attachment; filename="${name}"`,
  })
const sendPreview = (req, res) => sendFile(req, res, VIDEO, { "Content-Type": "video/mp4" })

/** A ZIP of files as they are, none of them packed: a header before each, and an index of the same at the end. */
function zipOf(files) {
  const lengths = (buffers) => sum(buffers.map((b) => b.length))
  const [bodies, index] = [[], []]
  let at = 0
  for (const { name, data, date } of files) {
    const about = Buffer.alloc(26)
    about.writeUInt16LE(20, 0) // the version it takes to read this: 2.0
    // Then two for flags and two for how it is packed: 0, not at all.
    about.writeUInt16LE((date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1), 6)
    about.writeUInt16LE(((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(), 8)
    about.writeUInt32LE(crc32(data), 10)
    about.writeUInt32LE(data.length, 14)
    about.writeUInt32LE(data.length, 18)
    about.writeUInt16LE(name.length, 22)
    const place = Buffer.alloc(14)
    place.writeUInt32LE(at, 10)
    const body = [Buffer.from("PK\x03\x04"), about, Buffer.from(name), data]
    bodies.push(...body)
    index.push(Buffer.from("PK\x01\x02\x14\x00"), about, place, Buffer.from(name))
    at += lengths(body)
  }
  const end = Buffer.alloc(22)
  end.write("PK\x05\x06")
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(lengths(index), 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...bodies, ...index, end])
}

function sendSet(req, res, jobs) {
  const files = jobs.map(({ file, finishedAt }) => ({ name: file.name, data: VIDEO, date: new Date(finishedAt) }))
  const name = fileName(jobs[0].request, { part: `${jobs.length} parts`, end: "zip" })
  sendFile(req, res, zipOf(files), { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"` })
}

/* The sounds */

/** How long a name takes that wasn't said before. */
const TO_SAY = 4 * SECOND

const SAMPLES = 8000 // a second

/** What to hear of an ident or a clock, as tones: from, to (in seconds) and pitch. */
function tonesOf({ kind, ...details }) {
  const end = lengthOf({ kind, details })
  if (kind === "ident") {
    const spoken = tracksOf(details) * TRACK
    // A gap after each, so they can be told apart.
    const tracks = Array.from({ length: tracksOf(details) }, (_, i) => [i * TRACK, (i + 0.8) * TRACK, 300 + i * 40])
    return [...tracks, [spoken, end, 1000]]
  }
  return [...(details.bars ? [[0, barsOf(details), 1000]] : []), ...(details.flash ? [[end - BEEP, end - BEEP + 0.1, 1000]] : [])]
}

/** A quiet stereo WAV of 16 bits. */
function soundOf(spec) {
  const { kind, ...details } = spec
  const size = Math.round(lengthOf({ kind, details }) * SAMPLES) * 4
  const wav = Buffer.alloc(44 + size)
  wav.write("RIFF", 0)
  wav.writeUInt32LE(36 + size, 4)
  wav.write("WAVEfmt ", 8)
  wav.writeUInt32LE(16, 16) // the size of what describes the sound
  wav.writeUInt16LE(1, 20) // plain samples
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(SAMPLES, 24)
  wav.writeUInt32LE(SAMPLES * 4, 28)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(16, 34)
  wav.write("data", 36)
  wav.writeUInt32LE(size, 40)
  for (const [from, to, pitch] of tonesOf(spec)) {
    for (let i = Math.round(from * SAMPLES); i < Math.round(to * SAMPLES); i++) {
      const value = Math.round(3000 * Math.sin((2 * Math.PI * pitch * i) / SAMPLES))
      wav.writeInt16LE(value, 44 + i * 4)
      wav.writeInt16LE(value, 46 + i * 4)
    }
  }
  return wav
}

/* The API */

/** Whether a request that changes something comes from this server's own pages. */
function isOwn(req, origin) {
  const { localAddress, localPort } = req.socket
  const here = [localAddress.replace(/^::ffff:/, ""), "localhost"].map((host) => addressOf(host, localPort))
  return Boolean(req.headers.origin) && [...here, origin].includes(req.headers.origin)
}

/** Where to find a server listening on this host. One that listens everywhere is found at localhost. */
export function addressOf(host, port) {
  if (["0.0.0.0", "::"].includes(host)) return `http://localhost:${port}`
  return `http://${isIPv6(host) ? `[${host}]` : host}:${port}`
}

async function readJSON(req) {
  if (!/^application\/json *(;|$)/i.test(req.headers["content-type"] ?? "")) {
    throw invalid({ message: "Send this as application/json." })
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size <= BODY_LIMIT) chunks.push(chunk)
  }
  if (size > BODY_LIMIT) throw invalid({ message: "Send at most 10 KB." })
  return parseJSON(Buffer.concat(chunks))
}

function parseJSON(bytes) {
  let value
  try {
    value = JSON.parse(bytes.toString("utf8"))
  } catch {
    // The parser's own message quotes what it was given.
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw invalid({ message: "This has to be a JSON object." })
  return value
}

/** A request, once it is known to be good. */
function checked(request, wrong) {
  if (wrong) throw invalid(wrong)
  return request
}

/** What sound is asked for. */
function wantedSound(query) {
  const spec = query.get("spec") ?? ""
  if (!/^[\w-]+$/.test(spec)) throw invalid({ field: "spec", message: "Say which sound, as base64url." })
  const wanted = parseJSON(Buffer.from(spec, "base64url"))
  const wrong = checkSound(wanted)
  if (wrong) throw invalid(wrong)
  return wanted
}

async function sound(req, res, query, names) {
  const wanted = wantedSound(query)
  if (wanted.kind === "ident") await names.ready(wanted.name.trim())
  sendFile(req, res, soundOf(wanted), { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=600" })
}

/** The drawing page and its script, asked for again each time but sent only when changed. */
function draw(req, res, name, type) {
  const data = readFileSync(path.join(import.meta.dirname, name))
  const etag = `"${createHash("sha256").update(data).digest("hex").slice(0, 24)}"`
  const headers = {
    ETag: etag,
    "Cache-Control": "private, no-cache",
    "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": "frame-ancestors 'self'",
  }
  if (req.headers["if-none-match"] === etag) return res.writeHead(304, headers).end()
  send(res, 200, { ...headers, "Content-Type": `${type}; charset=utf-8` }, data)
}

async function answer(req, res, { route, query, jobs, full, origin, names }) {
  const changes = req.method === "POST" || req.method === "DELETE"
  if (changes && !isOwn(req, origin)) throw new Refusal(403, "forbidden", "That didn't come from this site.")
  const fits = (bytes) => !full && jobs.fits(bytes)
  const method = req.method === "HEAD" ? "GET" : req.method
  const [, first, second, third] = /^\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(route) ?? []

  switch (`${method} /${[first, second && "*", third].filter(Boolean).join("/")}`) {
    case "GET /me":
      return sendJSON(res, 200, { user: "sam" })
    case "GET /options":
      return sendJSON(res, 200, options)
    case "GET /sound":
      return sound(req, res, query, names)
    case "GET /sound/*":
      if (second !== "progress") break
      return sendJSON(res, 200, { progress: names.progress(wantedSound(query)) })
    case "POST /estimate": {
      const request = await readJSON(req)
      checked(request, request.parts === undefined ? check(request) : checkSet(request))
      const all = request.parts === undefined ? [request] : partsOf(request)
      const bytes = sum(all.map(bytesOf))
      return sendJSON(res, 200, {
        bytes,
        seconds: sum(all.map(secondsToMake)),
        warn: bytes > options.limits.warnBytes,
        fits: fits(bytes),
        startAt: startOf(request),
      })
    }
    case "GET /jobs":
      return sendJSON(res, 200, jobs.list())
    case "POST /jobs": {
      const { set, ...request } = await readJSON(req)
      checked(request, check(request))
      if (set !== undefined && typeof set !== "string") throw invalid({ field: "set", message: "This has to be the id of a set." })
      if (!fits(bytesOf(request))) throw new Refusal(507, "no_space", "There isn't room for this video. Delete some first.")
      return sendJSON(res, 202, set === undefined ? jobs.add(request) : jobs.addAgain(request, set))
    }
    case "POST /sets": {
      const request = await readJSON(req)
      checked(request, checkSet(request))
      if (!fits(sum(partsOf(request).map(bytesOf)))) {
        throw new Refusal(507, "no_space", "There isn't room for these videos. Delete some first.")
      }
      return sendJSON(res, 202, jobs.addSet(request))
    }
    case "GET /sets/*/file": {
      const parts = jobs.getSet(second)
      if (!parts.every((j) => j.file)) throw new Refusal(409, "not_ready", "Some of these videos have no file yet.")
      return sendSet(req, res, parts)
    }
    case "DELETE /sets/*":
      jobs.removeSet(second)
      return res.writeHead(204, { "Cache-Control": PRIVATE }).end()
    case "GET /jobs/*":
      return sendJSON(res, 200, jobs.get(second))
    case "DELETE /jobs/*":
      jobs.remove(second)
      return res.writeHead(204, { "Cache-Control": PRIVATE }).end()
    case "GET /jobs/*/file":
    case "GET /jobs/*/preview": {
      const { file } = jobs.get(second)
      if (!file) throw new Refusal(409, "not_ready", "This video has no file yet.")
      return third === "file" ? sendVideo(req, res, file.name) : sendPreview(req, res)
    }
    case "GET /library":
      return sendJSON(res, 200, { groups: LIBRARY })
    case "GET /library/*":
      if (!LIBRARY.some((g) => g.files.some((f) => f.name === second))) throw notFound()
      return sendVideo(req, res, second)
    case "GET /library/*/preview":
      if (!LIBRARY.some((g) => g.id === second)) throw notFound()
      return sendPreview(req, res)
  }
  if (method === "GET" && route === "/draw/") return draw(req, res, "media-draw.html", "text/html")
  if (method === "GET" && route === "/draw/media-rules.mjs") return draw(req, res, "media-rules.mjs", "text/javascript")
  throw notFound()
}

/* The pages, as the site's own server gives them */

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
}

function sendPage(req, res, out, at, search) {
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { Allow: "GET, HEAD" }, "method not allowed\n")
  const read = (file) => {
    try {
      return readFileSync(path.join(out, file))
    } catch {
      return null // not there, or a folder
    }
  }
  const file = (name, status = 200) => {
    const data = read(name)
    if (!data) return false
    send(res, status, { "Content-Type": TYPES[path.extname(name)] ?? "application/octet-stream", "Cache-Control": "no-cache" }, data)
    return true
  }
  const redirect = (status, to) => send(res, status, { Location: to, "Cache-Control": "no-store" })

  // No empty part, and none that starts with a dot: nothing outside the build, or hidden in it.
  if (/^(\/[^/.\0][^/\0]*)*\/?$/.test(at) && at) {
    if (/^\/media\/?$/.test(at) && read("media/idents/index.html")) return redirect(302, "/media/idents/")
    if (file(at.endsWith("/") ? `${at}index.html` : at)) return
    if (read(`${at}/index.html`)) return redirect(301, `${encodeURI(at)}/${search}`)
  }
  if (!file("404.html", 404)) send(res, 404, { "Content-Type": "text/plain; charset=utf-8" }, "404 page not found\n")
}

/* The switches */

const SWITCHES = ["signed-out", "down", "slow", "nospace"]
const SIGN_IN = "/standin/sign-in"

const signInPage = (link) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Sign in (stand-in)</title>
<p>Stand-in for the sign-in page.</p>
${link}
</html>
`

/**
 * A page that belongs to no site, because of the sandbox: like a real sign-in
 * page on another address, a frame showing it can't be reached into.
 */
function signIn(res, to) {
  const page = /^\/media\/(?!api\/)[\w/-]*$/.test(to) ? to : "/media/idents/"
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "sandbox" }
  send(res, 200, headers, signInPage(`<p><a href="${page}?standin=off">Sign in</a></p>`))
}

/** What a lost login looks like: a redirect to the sign-in page, or for a script a 401 with a page in it. */
function signedOut(req, res, at) {
  const reads = req.method === "GET" || req.method === "HEAD"
  if (reads && !req.headers.accept?.includes("application/json")) {
    return send(res, 302, { Location: `${SIGN_IN}?to=${encodeURIComponent(at)}`, "Cache-Control": "no-store" })
  }
  send(res, 401, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }, signInPage(""))
}

/* The server */

const under = (at, dir) => at === dir || at.startsWith(`${dir}/`)

/**
 * The stand-in, not yet listening. now gives the time in milliseconds, wait
 * lets some pass, out is the folder with the built pages, and origin is an
 * address its pages are also seen at.
 */
export function createStandIn({
  now = Date.now,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  out = path.join(import.meta.dirname, "../out"),
  origin = "",
} = {}) {
  const jobs = new Jobs(now)
  /** The names said so far. A new one takes a while, for everyone who asks for it in the meantime too. */
  const said = new Map()
  const names = {
    ready(name) {
      if (!said.has(name)) said.set(name, { from: now(), done: wait(TO_SAY) })
      return said.get(name).done
    },
    /** How much of a sound is made, track by track. Null for one without a name in it. */
    progress({ kind, name, tracks }) {
      if (kind !== "ident") return null
      const from = said.get(name.trim())?.from
      return from === undefined ? 0 : spoken({ kind, details: { tracks } }, Math.min(1, (now() - from) / TO_SAY))
    },
  }
  const context = { jobs, names, origin: origin && new URL(origin).origin }

  async function handle(req, res) {
    const [, raw, search] = /^([^?]*)(.*)$/s.exec(req.url)
    const query = new URLSearchParams(search)
    let at
    try {
      at = decodeURIComponent(raw)
    } catch {
      at = "" // finds nothing
    }
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")

    const kept = /(?:^|; *)standin=([\w-]+)/.exec(req.headers.cookie ?? "")?.[1]
    const asked = query.get("standin")
    if (asked !== null) {
      const cookie = SWITCHES.includes(asked) ? `standin=${asked}; Path=/` : "standin=; Path=/; Max-Age=0"
      res.setHeader("Set-Cookie", `${cookie}; HttpOnly; SameSite=Lax`)
      if (asked === "restart") jobs.restart()
    }
    const on = asked ?? kept

    if (at === SIGN_IN) return signIn(res, query.get("to") ?? "")
    if (!under(at, "/media/api")) {
      res.setHeader("X-Frame-Options", "DENY")
      if (under(at, "/api")) return sendJSON(res, 404, { message: "not found" }, "no-store")
      // The page that turns this switch on is still shown, to see what it makes of it.
      if (under(at, "/media") && on === "signed-out" && kept === on) return signedOut(req, res, at)
      return sendPage(req, res, out, at, search)
    }
    if (on === "slow") await wait(3 * SECOND)
    if (on === "signed-out") return signedOut(req, res, at)
    if (on === "down" || !under(at, API)) {
      return sendJSON(res, 503, { error: { code: "unavailable", message: "The video service isn't available." } }, "no-store")
    }
    await answer(req, res, { ...context, route: at.slice(API.length), query, full: on === "nospace" })
  }

  return createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (e instanceof Refusal) return sendJSON(res, e.status, e.body)
      console.error(e.stack)
      if (res.headersSent) res.destroy()
      else sendJSON(res, 500, { error: { code: "failed", message: "Something went wrong." } })
    })
  })
}

function main() {
  const { values } = parseArgs({
    options: {
      port: { type: "string", default: "7781" },
      host: { type: "string", default: "127.0.0.1" },
      origin: { type: "string" },
    },
  })
  if (!existsSync(path.join(import.meta.dirname, "../out/index.html"))) {
    console.error("no page build in frontend/out: run `pnpm build` first")
    process.exit(1)
  }
  const server = createStandIn({ origin: values.origin })
  server.listen(Number(values.port), values.host, () => {
    console.log(`stand-in: ${values.origin ?? addressOf(values.host, server.address().port)}/media/idents/`)
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main()
