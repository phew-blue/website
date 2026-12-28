import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import type { Server } from "node:http"
import type { AddressInfo } from "node:net"
import os from "node:os"
import path from "node:path"
import { crc32 } from "node:zlib"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { api } from "@/lib/media/api"
import { check, defaults, soundSpec, toRequest } from "@/lib/media/details"
import type { Kind, Options } from "@/lib/media/types"
import { addressOf, createStandIn } from "../../scripts/media-stand-in.mjs"
import * as fixture from "./options"

/*
 * What the service answers, written out here rather than taken from types.ts:
 * types say nothing about the JSON that really arrives.
 */

const text = expect.any(String)
const number = expect.any(Number)
const oneOf = (...values: string[]) => expect.stringMatching(new RegExp(`^(${values.join("|")})$`))
const DATE = expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)
const JSON_TYPE = "application/json; charset=utf-8"

const ident = {
  kind: "ident",
  details: { name: "Red", tracks: 8 },
  output: { size: "1080", rate: "50i", codec: "xdcam", wrap: "mxf", channels: "auto", layout: "split", bits: "24", level: "-18" },
}
const clock = { ...ident, kind: "clock", details: { seconds: 30, bars: true, title: "Show" } }
const countdown = { ...ident, kind: "countdown", details: { mode: "length", seconds: 60, title: "Kick-off", look: "bar" } }
const toTime = { ...countdown, details: { mode: "time", seconds: 300, until: "00:02" } }
const long = { ...countdown, details: { mode: "length", seconds: 301 } }
const mp4 = { ...ident.output, rate: "50p", codec: "h264", wrap: "mp4", layout: "one" }

const START = Date.parse("2026-12-24T12:00:00Z")
const DAY = 24 * 3600 * 1000
let time: number
let waited: number[]
const pass = (seconds: number) => { time += seconds * 1000 }

let out: string
beforeAll(() => {
  out = mkdtempSync(path.join(os.tmpdir(), "stand-in-"))
  const page = (file: string, body: string) => {
    mkdirSync(path.dirname(path.join(out, file)), { recursive: true })
    writeFileSync(path.join(out, file), body)
  }
  page("index.html", "home")
  page("404.html", "no such page")
  page("media/idents/index.html", "idents")
  page("_next/static/a.js", "script")
  page(".keep", "")
})
afterAll(() => rmSync(out, { recursive: true }))

let server: Server
let base: string
const start = async (options = {}, host = "127.0.0.1") => {
  server = createStandIn({ now: () => time, wait: async (ms: number) => { waited.push(ms) }, out, ...options })
  await new Promise<void>((resolve) => server.listen(0, host, resolve))
  base = addressOf(host, (server.address() as AddressInfo).port)
}
const stop = () => new Promise((resolve) => {
  server.close(resolve)
  server.closeAllConnections()
})
beforeEach(async () => {
  time = START
  waited = []
  await start()
})
afterEach(stop)

const get = (url: string, headers: Record<string, string> = {}, method = "GET") =>
  fetch(base + url, { method, headers, redirect: "manual" })
const v1 = (url: string, headers?: Record<string, string>, method?: string) => get(`/media/api/v1${url}`, headers, method)
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/media/api/v1${url}`, {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
    redirect: "manual",
  })
const remove = (id: string, headers: Record<string, string> = { Origin: base }) => v1(`/jobs/${id}`, headers, "DELETE")
/** Makes a job and gives its id. */
const make = async (body: unknown = ident): Promise<string> => {
  const reply = await post("/jobs", body)
  expect(reply.status).toBe(202)
  return (await reply.json()).id
}
const job = async (id: string) => (await v1(`/jobs/${id}`)).json()
const list = async () => (await v1("/jobs")).json()

const refusal = async (reply: Response, status: number, code: string, field?: string) => {
  const body = await reply.json()
  expect({ status: reply.status, body }).toStrictEqual({
    status,
    body: { error: { code, message: expect.stringMatching(/\.$/), ...(field && { field }) } },
  })
  expect(reply.headers.get("content-type")).toBe(JSON_TYPE)
}

/** What a job holds whatever its state. */
const jobShape = {
  id: expect.stringMatching(/^[0-9a-f]{16}$/),
  kind: "ident",
  title: "Red",
  summary: "1080 50i, XDCAM HD422, 8 tracks",
  lane: "short",
  createdAt: "2026-12-24T12:00:00Z",
  estimate: { bytes: number, seconds: number },
  startAt: null,
  set: null,
  request: ident,
}
const unfinished = { ...jobShape, finishedAt: null, file: null, preview: null, error: null }

describe("reading", () => {
  it("says who is signed in", async () => {
    const reply = await v1("/me")
    expect(reply.status).toBe(200)
    expect(reply.headers.get("content-type")).toBe(JSON_TYPE)
    expect(reply.headers.get("cache-control")).toBe("private, no-store")
    expect(await reply.json()).toStrictEqual({ user: text })
  })

  it("lists what can be picked", async () => {
    const reply = await v1("/options")
    expect(reply.headers.get("cache-control")).toBe("private, no-store")
    const options = await reply.json()
    expect(options).toStrictEqual({
      version: text,
      sizes: expect.any(Array),
      rates: expect.any(Array),
      codecs: expect.any(Array),
      allowed: expect.any(Object),
      presets: expect.any(Array),
      looks: [{ id: "numbers", label: text }, { id: "bar", label: text }, { id: "face", label: text }],
      colours: expect.any(Array),
      limits: { waiting: 6, warnBytes: 10_000_000_000, countdownSeconds: [5, 3600], clockSeconds: [10, 60], barsSeconds: [5, 120], tracks: [1, 16], parts: [1, 20] },
    })
    const each = (items: unknown[], shape: object) => {
      expect(items.length).toBeGreaterThan(1)
      for (const item of items) expect(item).toStrictEqual(shape)
    }
    each(options.sizes, { id: text, label: text })
    each(options.rates, { id: text, label: text, tb: number, exact: expect.any(Boolean) })
    each(options.colours, { id: text, hex: expect.stringMatching(/^#[0-9a-f]{6}$/) })
    for (const codec of options.codecs) {
      expect(codec).toStrictEqual({
        id: text,
        label: text,
        group: codec.group === null ? null : text,
        wraps: expect.any(Array),
        // An MP4 is always stereo, so its codec has none.
        ...(codec.wraps.join() === "mp4" ? {} : { maxChannels: number }),
        quality: oneOf("low", "standard", "high"),
      })
      for (const wrap of codec.wraps) expect(wrap).toEqual(oneOf("mp4", "mov", "mxf"))
    }
    const ids = (items: { id: string }[]) => items.map((x) => x.id)
    expect(Object.keys(options.allowed).sort()).toEqual(ids(options.sizes).sort())
    for (const rates of Object.values<Record<string, string[]>>(options.allowed)) {
      for (const [rate, codecs] of Object.entries(rates)) {
        expect(ids(options.rates)).toContain(rate)
        for (const codec of codecs) expect(ids(options.codecs)).toContain(codec)
      }
    }
    each(options.presets, {
      id: text,
      label: text,
      output: { size: text, rate: text, codec: text, wrap: text, channels: text, layout: text, bits: text, level: text },
    })
    expect(options.presets.map((p: { label: string }) => p.label)).toEqual(["Phone", "HyperDeck", "EVS"])
    expect(options.presets[1].output).toMatchObject({
      size: "1080", rate: "50p", codec: "proreshq", wrap: "mov", layout: "one", bits: "24",
    })
  })

  it("has every size, rate and codec there is", async () => {
    const got: Options = await (await v1("/options")).json()
    const want = fixture.options
    const facts = (o: Options) => ({
      sizes: o.sizes.map((s) => s.id),
      rates: o.rates.map(({ label, ...rate }) => rate),
      // In order: the first that fits is the one picked.
      codecs: o.codecs.map(({ label, wraps, ...codec }) => ({ ...codec, wraps: wraps.toSorted() })),
      allowed: Object.entries(o.allowed).flatMap(([size, rates]) =>
        Object.entries(rates).map(([rate, codecs]) => `${size} ${rate}: ${codecs.toSorted()}`)).sort(),
    })
    expect(facts(got)).toEqual(facts(want))
  })

  it("lists the ready-made checks, which can be fetched and played", async () => {
    const { groups, ...rest } = await (await v1("/library")).json()
    expect(rest).toEqual({})
    expect(groups.length).toBeGreaterThan(1)
    for (const { files, ...group } of groups) {
      expect(group).toStrictEqual({ id: text, title: text, preview: `/media/api/v1/library/${group.id}/preview` })
      expect((await get(group.preview)).headers.get("content-type")).toBe("video/mp4")
      expect(files.length).toBeGreaterThan(0)
      for (const file of files) {
        expect(file).toStrictEqual({
          machine: text, format: text, name: text, bytes: number, url: `/media/api/v1/library/${file.name}`,
        })
        const reply = await get(file.url)
        expect(reply.status).toBe(200)
        expect(reply.headers.get("content-disposition")).toBe(`attachment; filename="${file.name}"`)
        expect((await reply.arrayBuffer()).byteLength).toBe(file.bytes)
      }
    }
  })

  it.each(["/library/none.mxf", "/library/none/preview", "/jobs/0000000000000000", "/jobs/0000000000000000/file",
    "/jobs/0000000000000000/preview", "/sets/0000000000000000/file", "/none", "/draw", "/draw/none", "/constructor", ""])("has no %s", async (url) => {
    await refusal(await v1(url), 404, "not_found")
  })

  it("answers HEAD without a body", async () => {
    const reply = await v1("/me", {}, "HEAD")
    expect(reply.status).toBe(200)
    expect(await reply.text()).toBe("")
  })
})

describe("making a video", () => {
  it("goes through every state in about ten seconds", async () => {
    const reply = await post("/jobs", ident)
    expect(reply.status).toBe(202)
    expect(reply.headers.get("cache-control")).toBe("private, no-store")
    const first = await reply.json()
    expect(first).toStrictEqual({ ...unfinished, state: "waiting", position: 1, progress: null })

    const seen: string[] = ["waiting"]
    for (let i = 0; i < 24; i++) {
      pass(0.5)
      const now = await job(first.id)
      if (now.state !== seen.at(-1)) seen.push(now.state)
      if (now.state === "ready") break
      const counts = ["sound", "drawing", "writing", "preview"].includes(now.state)
      expect(now).toStrictEqual({ ...unfinished, state: text, position: now.state === "waiting" ? 1 : 0, progress: counts ? number : null })
      if (counts) {
        expect(now.progress).toBeGreaterThanOrEqual(0)
        expect(now.progress).toBeLessThanOrEqual(1)
      }
    }
    expect(seen).toEqual(["waiting", "sound", "drawing", "writing", "preview", "ready"])
    expect(time - START).toBe(10_000)

    const url = `/media/api/v1/jobs/${first.id}`
    expect(await job(first.id)).toStrictEqual({
      ...jobShape,
      state: "ready",
      position: 0,
      progress: null,
      finishedAt: "2026-12-24T12:00:10Z",
      file: { name: expect.stringMatching(/^[a-z0-9-]+\.mxf$/), bytes: number, url: `${url}/file` },
      preview: `${url}/preview`,
      error: null,
    })
  })

  it("counts the tracks as they are spoken, but has no progress for a sound that is there at once", async () => {
    const id = await make()
    pass(1.5)
    const { state, progress } = await job(id)
    pass(1)
    const later = await job(id)
    expect([state, later.state]).toEqual(["sound", "sound"])
    // Eight tracks.
    expect([progress * 8, later.progress * 8].every(Number.isInteger)).toBe(true)
    expect(later.progress).toBeGreaterThan(progress)
    await remove(id)
    const other = await make(clock)
    pass(2)
    expect(await job(other)).toMatchObject({ state: "sound", progress: null })
  })

  it("moves the progress on within a state", async () => {
    const id = await make()
    pass(4)
    const { state, progress } = await job(id)
    pass(1)
    const later = await job(id)
    expect([state, later.state]).toEqual(["drawing", "drawing"])
    expect(later.progress).toBeGreaterThan(progress)
  })

  it("names the look in a countdown's summary", async () => {
    const look = async (look: string) => (await job(await make({ ...countdown, details: { ...countdown.details, look } }))).summary
    expect(await look("bar")).not.toBe(await look("face"))
    const bar = async (bar?: string) => (await job(await make({ ...countdown, details: { ...countdown.details, bar } }))).summary
    expect(await bar("drain")).toBe(await bar())
    expect(await bar("fill")).toContain("bar that fills")
  })

  it("lists the jobs, newest first", async () => {
    expect(await list()).toStrictEqual({ jobs: [], cleared: [] })
    const first = await make()
    pass(1)
    const second = await make(clock)
    const { jobs } = await list()
    expect(jobs.map((j: { id: string }) => j.id)).toEqual([second, first])
    expect(jobs[1]).toStrictEqual(await job(first))
  })

  it("makes one at a time in each lane", async () => {
    const [a, b, c] = [await make(), await make(), await make(clock)]
    const [x, y] = [await make(long), await make(long)]
    const all = async () => Promise.all([a, b, c, x, y].map(async (id) => {
      const { lane, state, position } = await job(id)
      return [lane, state, position]
    }))
    // The first in line has 1, also before anything is being made.
    expect(await all()).toEqual([
      ["short", "waiting", 1], ["short", "waiting", 2], ["short", "waiting", 3], ["long", "waiting", 1], ["long", "waiting", 2],
    ])
    pass(2)
    expect(await all()).toEqual([
      ["short", "sound", 0], ["short", "waiting", 1], ["short", "waiting", 2], ["long", "sound", 0], ["long", "waiting", 1],
    ])
    pass(9)
    expect(await all()).toEqual([
      ["short", "ready", 0], ["short", "sound", 0], ["short", "waiting", 1], ["long", "ready", 0], ["long", "sound", 0],
    ])
    // However long nobody asked, each one took its turn.
    pass(60)
    expect((await job(b)).finishedAt).toBe("2026-12-24T12:00:19Z")
    expect((await job(c)).finishedAt).toBe("2026-12-24T12:00:28Z")
  })

  it("puts a countdown of exactly five minutes in the short lane", async () => {
    const id = await make({ ...countdown, details: { mode: "length", seconds: 300 } })
    expect((await job(id)).lane).toBe("short")
  })

  it("lets six wait, both lanes together", async () => {
    await make()
    await make(long)
    pass(1)
    const waiting = []
    for (const body of [ident, long, clock, long, countdown, ident]) waiting.push(await make(body))
    await refusal(await post("/jobs", ident), 429, "queue_full")
    await remove(waiting[0])
    await make()
    await refusal(await post("/jobs", long), 429, "queue_full")
  })

  it("takes a waiting job out, stops a running one, and deletes a finished one", async () => {
    const [a, b, c] = [await make(), await make(), await make()]
    pass(1)
    const gone = await remove(b)
    expect([gone.status, await gone.text(), gone.headers.get("cache-control")]).toEqual([204, "", "private, no-store"])
    await refusal(await v1(`/jobs/${b}`), 404, "not_found")
    expect((await job(c)).position).toBe(1)

    pass(3)
    expect((await remove(a)).status).toBe(204)
    expect((await job(c)).state).toBe("sound")
    pass(9)
    expect((await job(c)).state).toBe("ready")
    expect((await remove(c)).status).toBe(204)
    expect(await list()).toStrictEqual({ jobs: [], cleared: [] })
    await refusal(await remove(c), 404, "not_found")
  })

  it("has no file until it is ready", async () => {
    const id = await make()
    await refusal(await v1(`/jobs/${id}/file`), 409, "not_ready")
    await refusal(await v1(`/jobs/${id}/preview`), 409, "not_ready")
  })
})

describe("a set", () => {
  const show = { ...ident, kind: "clock", details: { seconds: 30, title: "Show" }, parts: 3 }
  const makeSet = async (body: unknown = show): Promise<{ id: string; jobs: { id: string }[] }> => {
    const reply = await post("/sets", body)
    expect(reply.status).toBe(202)
    return reply.json()
  }
  const removeSet = (id: string, headers: Record<string, string> = { Origin: base }) => v1(`/sets/${id}`, headers, "DELETE")
  const states = (ids: string[]) => Promise.all(ids.map(async (id) => (await job(id)).state))
  const ids = (jobs: { id: string }[]) => jobs.map((j) => j.id)
  const listed = async () => ids((await list()).jobs)

  it("is a job for each part, made in turn", async () => {
    const reply = await post("/sets", show)
    expect(reply.status).toBe(202)
    expect(reply.headers.get("cache-control")).toBe("private, no-store")
    const { id, jobs, ...rest } = await reply.json()
    expect(rest).toEqual({})
    expect(id).toMatch(/^[0-9a-f]{16}$/)
    const { parts: _, ...clock } = show
    expect(jobs).toStrictEqual([1, 2, 3].map((n) => ({
      ...unfinished,
      kind: "clock",
      summary: "1080 50i, XDCAM HD422, 30 seconds",
      title: "Show",
      state: "waiting",
      position: n,
      progress: null,
      set: { id, count: 3 },
      request: { ...clock, details: { ...clock.details, part: `${n} of 3` } },
    })))
    // Newest first, as ever.
    expect(await listed()).toEqual(ids(jobs).reverse())
    pass(10)
    expect(await states(ids(jobs))).toEqual(["ready", "sound", "waiting"])
    pass(18)
    expect(await states(ids(jobs))).toEqual(["ready", "ready", "ready"])
    const names = await Promise.all(ids(jobs).map(async (one) => (await job(one)).file.name))
    expect(names).toEqual([1, 2, 3].map((n) => `show-part-${n}-of-3-1080-50i-xdcam.mxf`))
  })

  it("has an estimate for all of it", async () => {
    const { parts: _, ...one } = show
    const [single, all] = await Promise.all([one, show].map(async (body) => (await post("/estimate", body)).json()))
    expect(all).toStrictEqual({ ...single, bytes: single.bytes * 3, seconds: single.seconds * 3 })
  })

  it.each<[field: string, unknown]>([
    ["parts", { ...show, parts: 1 }],
    ["parts", { ...show, parts: 21 }],
    ["parts", { ...show, parts: "3" }],
    ["parts", { ...show, parts: 2.5 }],
    ["parts", { ...show, parts: null }],
    ["kind", { ...ident, parts: 3 }],
    ["details.part", { ...show, details: { ...show.details, part: "1 of 3" } }],
    ["details.seconds", { ...show, details: { seconds: 5 } }],
    ["details", { ...show, details: undefined }],
    ["output.rate", { ...show, output: { ...show.output, rate: "49i" } }],
    ["set", { ...show, set: "0000000000000000" }],
  ])("is refused for %s", async (field, body) => {
    await refusal(await post("/sets", body), 400, "invalid", field)
    await refusal(await post("/estimate", body), 400, "invalid", field)
    expect(await listed()).toEqual([])
  })

  it("needs its number of parts, which a single job doesn't take", async () => {
    await refusal(await post("/sets", { ...show, parts: undefined }), 400, "invalid", "parts")
    await refusal(await post("/jobs", show), 400, "invalid", "parts")
  })

  it("is made whole or not at all", async () => {
    await refusal(await post("/sets", show, { Cookie: "standin=nospace" }), 507, "no_space")
    await refusal(await post("/sets", show, { Origin: "https://example.com" }), 403, "forbidden")
    for (let i = 0; i < 6; i++) await make()
    await refusal(await post("/sets", show), 429, "queue_full")
    expect(await listed()).toHaveLength(6)
  })

  it("counts as one that waits, for as long as any of it does", async () => {
    await makeSet()
    for (let i = 0; i < 5; i++) await make()
    await refusal(await post("/jobs", ident), 429, "queue_full")
    pass(10)
    await refusal(await post("/jobs", ident), 429, "queue_full")
    // Now its last part is being made.
    pass(9)
    await make()
  })

  it("is deleted at once, whatever its parts are doing", async () => {
    const other = await make()
    const { id, jobs } = await makeSet()
    const after = await make()
    pass(22)
    expect(await states(ids(jobs))).toEqual(["ready", "drawing", "waiting"])
    await refusal(await removeSet(id, {}), 403, "forbidden")
    const gone = await removeSet(id)
    expect([gone.status, await gone.text(), gone.headers.get("cache-control")]).toEqual([204, "", "private, no-store"])
    expect(await listed()).toEqual([after, other])
    expect((await job(after)).state).toBe("sound")
    await refusal(await removeSet(id), 404, "not_found")
  })

  it("carries on without a part that was deleted, down to the last", async () => {
    const { id, jobs: [first, second, third] } = await makeSet()
    await remove(second.id)
    expect(await listed()).toEqual([third.id, first.id])
    expect((await job(third.id)).set).toEqual({ id, count: 3 })
    await remove(first.id)
    await refusal(await v1(`/sets/${id}/file`), 409, "not_ready")
    pass(10)
    expect((await v1(`/sets/${id}/file`)).status).toBe(200)
    await remove(third.id)
    await refusal(await v1(`/sets/${id}/file`), 404, "not_found")
  })

  describe("with a failed part", () => {
    const failed = async () => {
      const { id, jobs } = await makeSet()
      pass(19)
      await v1("/me?standin=restart")
      expect(await states(ids(jobs))).toEqual(["ready", "ready", "failed"])
      return { id, jobs, last: await job(jobs[2].id) }
    }

    it("takes a new one in its place", async () => {
      const { id, jobs, last } = await failed()
      await refusal(await v1(`/sets/${id}/file`), 409, "not_ready")
      const reply = await post("/jobs", { ...last.request, set: id })
      expect(reply.status).toBe(202)
      const again = await reply.json()
      expect(again).toMatchObject({ state: "waiting", set: { id, count: 3 } })
      expect(again.request).toStrictEqual(last.request)
      expect(await listed()).toEqual([again.id, jobs[1].id, jobs[0].id])
      pass(10)
      expect((await v1(`/sets/${id}/file`)).status).toBe(200)
    })

    it("takes nothing else", async () => {
      const { id, last } = await failed()
      const at = (part: string) => ({ ...last.request, details: { ...last.request.details, part }, set: id })
      await refusal(await post("/jobs", at("1 of 3")), 400, "invalid", "set")
      await refusal(await post("/jobs", at("4 of 4")), 400, "invalid", "set")
      await refusal(await post("/jobs", { ...last.request, set: 5 }), 400, "invalid", "set")
      await refusal(await post("/jobs", { ...last.request, set: "0000000000000000" }), 404, "not_found")
      expect(await listed()).toHaveLength(3)
    })
  })

  describe("in one file", () => {
    const ready = async () => {
      const { id, jobs } = await makeSet()
      pass(28)
      return { url: `/sets/${id}/file`, jobs }
    }

    /** The files in a ZIP, read from the index at its end as an unzip does, with every field checked on the way. */
    const unzip = (zip: Buffer) => {
      const end = zip.length - 22
      expect(zip.readUInt32LE(end)).toBe(0x06054b50)
      const [count, size, start] = [zip.readUInt16LE(end + 10), zip.readUInt32LE(end + 12), zip.readUInt32LE(end + 16)]
      expect([zip.readUInt16LE(end + 8), start + size, zip.readUInt16LE(end + 20)]).toEqual([count, end, 0])
      let at = start
      let next = 0
      const files = Array.from({ length: count }, () => {
        expect(zip.readUInt32LE(at)).toBe(0x02014b50)
        const nameEnd = at + 46 + zip.readUInt16LE(at + 28)
        const name = zip.toString("latin1", at + 46, nameEnd)
        const local = zip.readUInt32LE(at + 42)
        expect([local, zip.readUInt32LE(local)]).toEqual([next, 0x04034b50])
        // From the version to the length of the name, both places say the same.
        expect(zip.toString("hex", local + 4, local + 30)).toBe(zip.toString("hex", at + 6, at + 32))
        const from = local + 30 + name.length
        expect(zip.toString("latin1", local + 30, from)).toBe(name)
        const length = zip.readUInt32LE(at + 24)
        const data = zip.subarray(from, from + length)
        // Stored, so as long as it was.
        expect([zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 16)]).toEqual([0, length, crc32(data)])
        next = from + length
        at = nameEnd
        return { name, data: data.toString("base64") }
      })
      expect([at, next]).toEqual([end, start])
      return files
    }

    it("is a ZIP of every part, stored as it is", async () => {
      const { url, jobs } = await ready()
      const reply = await v1(url)
      expect(Object.fromEntries(reply.headers)).toMatchObject({
        "content-type": "application/zip",
        "content-disposition": 'attachment; filename="show-3-parts-1080-50i-xdcam.zip"',
        "accept-ranges": "bytes",
        "cache-control": "private, no-store",
      })
      const files = await Promise.all(ids(jobs).map(async (id) => {
        const { file } = await job(id)
        return { name: file.name, data: Buffer.from(await (await get(file.url)).arrayBuffer()).toString("base64") }
      }))
      expect(unzip(Buffer.from(await reply.arrayBuffer()))).toEqual(files)
    })

    it("can be asked for in pieces, later too", async () => {
      const { url } = await ready()
      const whole = await v1(url)
      const all = Buffer.from(await whole.arrayBuffer())
      pass(60)
      const rest = await v1(url, { Range: "bytes=1000-", "If-Range": whole.headers.get("etag")! })
      expect([rest.status, rest.headers.get("content-range")]).toEqual([206, `bytes 1000-${all.length - 1}/${all.length}`])
      expect(Buffer.from(await rest.arrayBuffer()).equals(all.subarray(1000))).toBe(true)
      const head = await v1(url, {}, "HEAD")
      expect([head.headers.get("content-length"), await head.text()]).toEqual([String(all.length), ""])
    })
  })

  it("is one of the fifteen that are kept, and cleared as one", async () => {
    await makeSet({ ...show, parts: 20 })
    pass(181)
    for (let i = 0; i < 14; i++) {
      await make()
      pass(10)
    }
    expect(await listed()).toHaveLength(34)
    await make()
    pass(10)
    const { jobs, cleared } = await list()
    expect(jobs).toHaveLength(15)
    expect(cleared).toStrictEqual([{ title: "Show", at: DATE, reason: "count" }])
  })
})

describe("clearing up", () => {
  /** Makes this many, each finished before the next. */
  const finish = async (count: number, body: object = ident) => {
    for (let i = 1; i <= count; i++) {
      await make({ ...body, details: { ...ident.details, name: `Red ${i}` } })
      pass(10)
    }
  }

  it("keeps fifteen", async () => {
    await finish(17)
    const { jobs, cleared } = await list()
    expect(jobs).toHaveLength(15)
    expect(cleared).toStrictEqual([
      { title: "Red 2", at: DATE, reason: "count" },
      { title: "Red 1", at: DATE, reason: "count" },
    ])
  })

  it("keeps them for thirty days, and says so for seven", async () => {
    await finish(1)
    time += 30 * DAY - 1000
    expect((await list()).jobs).toHaveLength(1)
    time += 2000
    expect(await list()).toStrictEqual({ jobs: [], cleared: [{ title: "Red 1", at: DATE, reason: "age" }] })
    time += 7 * DAY + 1000
    expect(await list()).toStrictEqual({ jobs: [], cleared: [] })
  })

  it("keeps 200 GB", async () => {
    const big = {
      kind: "countdown",
      details: { mode: "length", seconds: 3600, title: "Big" },
      output: { ...ident.output, rate: "50p", codec: "prores", wrap: "mov" },
    }
    const { bytes } = await (await post("/estimate", big)).json()
    expect(bytes).toBeGreaterThan(100e9)
    expect(bytes).toBeLessThan(200e9)
    await make(big)
    pass(10)
    const second = await make(big)
    pass(10)
    const { jobs, cleared } = await list()
    expect(jobs.map((j: { id: string }) => j.id)).toEqual([second])
    expect(cleared).toStrictEqual([{ title: "Big", at: DATE, reason: "space" }])
  })
})

describe("estimates", () => {
  const estimate = async (body: unknown) => (await post("/estimate", body)).json()

  it("answers without making anything", async () => {
    const reply = await post("/estimate", ident)
    expect(reply.status).toBe(200)
    expect(reply.headers.get("cache-control")).toBe("private, no-store")
    expect(await reply.json()).toStrictEqual({ bytes: number, seconds: number, warn: false, fits: true, startAt: null })
    expect((await list()).jobs).toEqual([])
  })

  it("warns over 10 GB, and says when there isn't room", async () => {
    const hour = { ...countdown, details: { mode: "length", seconds: 3600 } }
    expect(await estimate(hour)).toMatchObject({ warn: true, fits: true })
    const huge = { ...hour, output: { ...ident.output, size: "2160", rate: "50p", codec: "prores", wrap: "mov" } }
    expect(await estimate(huge)).toMatchObject({ warn: true, fits: false })
    await refusal(await post("/jobs", huge), 507, "no_space")
  })

  it("says when to start a countdown to a time, the day before if need be", async () => {
    expect(await estimate(toTime)).toMatchObject({ startAt: "23:57:00" })
    expect((await job(await make(toTime))).startAt).toBe("23:57:00")
  })
})

describe("refusals", () => {
  const details = (d: object, base: { details: object } = ident) => ({ ...base, details: { ...base.details, ...d } })
  const output = (o: object, base: { output: object } = ident) => ({ ...base, output: { ...base.output, ...o } })
  const without = (key: string, from: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(from).filter(([k]) => k !== key))

  it.each<[field: string | undefined, unknown]>([
    [undefined, "{"],
    [undefined, "[]"],
    [undefined, "null"],
    ["kind", { ...ident, kind: "sync" }],
    ["kind", { ...ident, kind: "constructor" }],
    ["other", { ...ident, other: 1 }],
    ["details", without("details", ident)],
    ["output", { ...ident, output: [] }],
    ["details.nmae", details({ nmae: "Red" })],
    ["details.name", details({ name: undefined })],
    ["details.name", details({ name: " " })],
    ["details.name", details({ name: "x".repeat(25) })],
    ["details.name", details({ name: 5 })],
    ["details.say", details({ say: "x".repeat(61) })],
    ["details.tracks", details({ tracks: 17 })],
    ["details.tracks", details({ tracks: "8" })],
    ["details.tracks", details({ tracks: 1.5 })],
    ["details.tracks", details({ tracks: null })],
    ["details.colour", details({ colour: "blue" })],
    ["details.logoSize", details({ logoSize: "xl" })],
    ["details.logoPos", details({ logoPos: "above" })],
    ["details.seconds", details({ seconds: 9 }, clock)],
    ["details.seconds", details({ seconds: 61 }, clock)],
    ["details.bars", details({ bars: "true" }, clock)],
    ["details.barsSeconds", details({ barsSeconds: 4 }, clock)],
    ["details.barsSeconds", details({ barsSeconds: "30" }, clock)],
    ["details.flash", details({ flash: 1 }, clock)],
    ["details.id", details({ id: "x".repeat(41) }, clock)],
    ["details.title", details({ title: "x".repeat(81) }, clock)],
    ["details.episode", details({ episode: "x".repeat(81) }, clock)],
    ["details.version", details({ version: "x".repeat(61) }, clock)],
    ["details.part", details({ part: "x".repeat(41) }, clock)],
    ["details.logoPos", details({ logoPos: "left" }, clock)],
    ["details.mode", details({ mode: "other" }, countdown)],
    ["details.seconds", details({ seconds: 4 }, countdown)],
    ["details.seconds", details({ seconds: 3601 }, countdown)],
    ["details.seconds", details({ seconds: undefined }, countdown)],
    ["details.look", details({ look: "round" }, countdown)],
    ["details.bar", details({ bar: "empty" }, countdown)],
    ["details.logoPos", details({ logoPos: "left" }, countdown)],
    ["details.until", details({ until: "19:30" }, countdown)],
    ["details.until", details({ until: undefined }, toTime)],
    ["details.until", details({ until: "24:00" }, toTime)],
    ["output.other", output({ other: "1" })],
    ["output.size", output({ size: "480" })],
    ["output.size", output({ size: 1080 })],
    ["output.rate", output({ rate: "49i" })],
    ["output.codec", output({ codec: "h264" })],
    ["output.codec", output({ codec: "xdcam", size: "2160", rate: "50p" })],
    ["output.wrap", output({ wrap: "mp4" })],
    ["output.channels", output({ channels: 8 })],
    ["output.channels", output({ channels: "3" })],
    ["output.channels", output({ channels: "4" })],
    ["output.channels", output({ channels: "16" })],
    ["output.channels", details({ tracks: 12 })],
    ["output.layout", output({ layout: "one" })],
    ["output.layout", output({ layout: "both" })],
    ["output.bits", output({ bits: 24 })],
    ["output.level", output({ level: "-19" })],
    ["output.level", output({ level: undefined })],
    ["output.tc", output({ tc: "10:00:00" })],
    ["output.tc", output({ tc: "10:00:00:25" })],
    ["output.tc", output({ tc: "10:00:00:00" }, toTime)],
    ["output.rate", output({ rate: "59.94i" }, toTime)],
  ])("%s", async (field, body) => {
    await refusal(await post("/estimate", body), 400, "invalid", field)
    await refusal(await post("/jobs", body), 400, "invalid", field)
    expect((await list()).jobs).toEqual([])
  })

  it.each([
    ["text of the longest length, counted in characters", details({ name: ` ${"😀".repeat(24)} ` })],
    ["any channels in an MP4", { ...details({ tracks: 16 }), output: { ...mp4, channels: "2" } }],
    ["an empty timecode", output({ tc: "" })],
    ["a timecode", output({ tc: "10:00:00:24" })],
  ])("takes %s", async (_, body) => {
    expect((await post("/estimate", body)).status).toBe(200)
  })

  it("needs the site's own Origin to change anything", async () => {
    const id = await make()
    for (const origin of [undefined, "", "null", "https://example.com", base.replace("http:", "https:")]) {
      const headers: Record<string, string> = origin === undefined ? {} : { Origin: origin }
      await refusal(await remove(id, headers), 403, "forbidden")
      const reply = await fetch(`${base}/media/api/v1/jobs`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(ident),
      })
      await refusal(reply, 403, "forbidden")
    }
    expect((await list()).jobs).toHaveLength(1)
  })

  it("takes the Origin it is told, and localhost", async () => {
    await stop()
    await start({ origin: "https://media.example.com/" })
    const from = async (origin: string) => (await post("/estimate", ident, { Origin: origin })).status
    expect(await from("https://media.example.com")).toBe(200)
    expect(await from(base.replace("127.0.0.1", "localhost"))).toBe(200)
    expect(await from("https://example.com")).toBe(403)
  })

  it("knows its own address on IPv6", async () => {
    await stop()
    await start({}, "::1")
    expect(base).toMatch(/^http:\/\/\[::1\]:\d+$/)
    expect((await post("/estimate", ident)).status).toBe(200)
  })

  it("needs JSON, of at most 10 KB", async () => {
    await refusal(await post("/jobs", ident, { "Content-Type": "text/plain" }), 400, "invalid")
    expect((await post("/estimate", ident, { "Content-Type": "application/json; charset=utf-8" })).status).toBe(200)
    await refusal(await post("/jobs", JSON.stringify(ident) + " ".repeat(10_000)), 400, "invalid")
  })
})

describe("files", () => {
  const ready = async () => {
    const id = await make()
    pass(10)
    return `/jobs/${id}`
  }

  it("is a download, and a video to play", async () => {
    const url = await ready()
    const { file } = await (await v1(url)).json()
    const got = await v1(`${url}/file`)
    expect(Object.fromEntries(got.headers)).toMatchObject({
      "content-type": "application/mxf",
      "content-length": String(file.bytes),
      "content-disposition": `attachment; filename="${file.name}"`,
      "accept-ranges": "bytes",
      "cache-control": "private, no-store",
      etag: expect.stringMatching(/^"[^"]+"$/),
    })
    expect((await got.arrayBuffer()).byteLength).toBe(file.bytes)

    const preview = await v1(`${url}/preview`)
    expect(preview.headers.get("content-type")).toBe("video/mp4")
    expect(preview.headers.get("content-disposition")).toBeNull()
    expect(preview.headers.get("cache-control")).toBe("private, no-store")
  })

  it("names the file after the title when it can", async () => {
    const name = async (name: string) => {
      const id = await make({ ...ident, details: { name } })
      pass(10)
      return (await job(id)).file.name
    }
    expect(await name("CAM A/1")).toBe("cam-a-1-1080-50i-xdcam.mxf")
    expect(await name("カメラ")).toBe("ident-1080-50i-xdcam.mxf")
  })

  const addresses: [string, () => Promise<string>][] = [
    ["a file", async () => `${await ready()}/file`],
    ["a preview", async () => `${await ready()}/preview`],
    ["a check's file", async () => `/library/${(await (await v1("/library")).json()).groups[0].files[0].name}`],
    ["a check's preview", async () => `/library/${(await (await v1("/library")).json()).groups[0].id}/preview`],
    ["a sound", async () => `/sound?spec=${soundSpec(ident as never)}`],
  ]
  it.each(addresses)("sends part of %s", async (_, find) => {
    const url = await find()
    const whole = await v1(url)
    const all = Buffer.from(await whole.arrayBuffer())
    const etag = whole.headers.get("etag")!
    const ask = async (headers: Record<string, string>, method = "GET") => {
      const reply = await v1(url, headers, method)
      return {
        status: reply.status,
        range: reply.headers.get("content-range"),
        length: Number(reply.headers.get("content-length")),
        // As text, which is quicker to compare than bytes.
        body: Buffer.from(await reply.arrayBuffer()).toString("base64"),
      }
    }
    const n = all.length
    const part = (from: number, to: number) =>
      ({ status: 206, range: `bytes ${from}-${to}/${n}`, length: to - from + 1, body: all.toString("base64", from, to + 1) })
    const full = { status: 200, range: null, length: n, body: all.toString("base64") }

    // Safari asks for the first two bytes before it plays anything.
    expect(await ask({ Range: "bytes=0-1" })).toEqual(part(0, 1))
    expect(await ask({ Range: "bytes=100-" })).toEqual(part(100, n - 1))
    expect(await ask({ Range: "bytes=-10" })).toEqual(part(n - 10, n - 1))
    expect(await ask({ Range: `bytes=5-${n + 5}` })).toEqual(part(5, n - 1))
    expect(await ask({ Range: `bytes=-${n + 5}` })).toEqual(part(0, n - 1))
    expect(await ask({ Range: "bytes=5-", "If-Range": etag })).toEqual(part(5, n - 1))

    expect(await ask({ Range: "bytes=5-", "If-Range": '"older"' })).toEqual(full)
    expect(await ask({ Range: "bytes=5-", "If-Range": `W/${etag}` })).toEqual(full)
    for (const odd of ["bytes=0-1,4-5", "bytes=5-1", "bytes=-", "lines=0-1"]) expect(await ask({ Range: odd })).toEqual(full)

    const none = { status: 416, range: `bytes */${n}`, length: 0, body: "" }
    expect(await ask({ Range: `bytes=${n}-` })).toEqual(none)
    expect(await ask({ Range: "bytes=-0" })).toEqual(none)

    expect(await ask({}, "HEAD")).toEqual({ ...full, body: "" })
  })

  it("has a small sample that a phone can start playing early", () => {
    const video = readFileSync(path.join(import.meta.dirname, "../../scripts/media-sample.mp4"))
    expect(video.length).toBeLessThan(50_000)
    // The index comes before the picture.
    expect(video.indexOf("moov")).toBeLessThan(video.indexOf("mdat"))
  })
})

describe("the sound", () => {
  const sound = (spec: unknown) => v1(`/sound?spec=${Buffer.from(JSON.stringify(spec)).toString("base64url")}`)
  const spec = { kind: "ident", name: "Red", say: "red", tracks: 8, rate: "50i", level: "-18" }

  it("is a WAV that may be kept for ten minutes", async () => {
    for (const ok of [spec, { kind: "clock", seconds: 30, bars: true, flash: false, rate: "50i", level: "-18" }]) {
      const reply = await sound(ok)
      expect(reply.status).toBe(200)
      expect(reply.headers.get("content-type")).toBe("audio/wav")
      expect(reply.headers.get("cache-control")).toBe("private, max-age=600")
    }
  })

  /** A WAV's length, and how loud it is from one second to another (0 to 1). */
  const listen = async (what: object) => {
    const wav = Buffer.from(await (await sound({ ...what, rate: "50i", level: "-18" })).arrayBuffer())
    expect([wav.toString("latin1", 0, 4), wav.toString("latin1", 8, 16), wav.toString("latin1", 36, 40)]).toEqual(["RIFF", "WAVEfmt ", "data"])
    expect(wav.readUInt32LE(4)).toBe(wav.length - 8)
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44)
    expect([wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt16LE(34)]).toEqual([1, 2, 16])
    const [rate, bytesPerSecond] = [wav.readUInt32LE(24), wav.readUInt32LE(28)]
    expect(bytesPerSecond).toBe(rate * 4)
    const samples = (from: number, to: number) =>
      Array.from({ length: Math.round((to - from) * rate) }, (_, i) => wav.readInt16LE(44 + (Math.round(from * rate) + i) * 4) / 32768)
    return {
      seconds: (wav.length - 44) / bytesPerSecond,
      loudest: (from: number, to: number) => samples(from, to).reduce((max, v) => Math.max(max, Math.abs(v)), 0),
      /** Times it crosses zero upwards a second: the pitch. */
      pitch: (from: number, to: number) => samples(from, to).filter((v, i, all) => i && v >= 0 && all[i - 1] < 0).length / (to - from),
    }
  }

  it("is as long as an ident: 1.8 s a track, each its own tone, then 5 s", async () => {
    const wav = await listen({ kind: "ident", name: "Red", tracks: 3 })
    expect(wav.seconds).toBeCloseTo(3 * 1.8 + 5, 2)
    const pitches = [0, 1, 2].map((track) => wav.pitch(track * 1.8 + 0.2, track * 1.8 + 1.2))
    expect(new Set(pitches.map(Math.round)).size).toBe(3)
    expect(wav.loudest(0, wav.seconds)).toBeLessThan(0.2)
    expect(wav.loudest(6, 10)).toBeGreaterThan(0)
    expect((await listen({ kind: "ident", name: "Red" })).seconds).toBeCloseTo(8 * 1.8 + 5, 2)
  })

  it("is as long as a clock, with its bars and its beep three seconds before the end", async () => {
    const plain = await listen({ kind: "clock", seconds: 10 })
    expect([plain.seconds, plain.loudest(0, 10)]).toEqual([10, 0])
    const beep = await listen({ kind: "clock", seconds: 10, flash: true })
    expect([beep.seconds, beep.loudest(0, 7), beep.loudest(8, 10)]).toEqual([10, 0, 0])
    expect(beep.loudest(7, 7.05)).toBeGreaterThan(0)
    const bars = await listen({ kind: "clock", seconds: 10, bars: true, flash: true })
    expect(bars.seconds).toBe(30)
    expect(bars.loudest(1, 19)).toBeGreaterThan(0)
    expect(bars.loudest(20, 27)).toBe(0)
    expect(bars.loudest(27, 27.05)).toBeGreaterThan(0)
    const longer = await listen({ kind: "clock", seconds: 10, bars: true, barsSeconds: 45 })
    expect(longer.seconds).toBe(55)
    expect(longer.loudest(40, 45)).toBeGreaterThan(0)
    expect(longer.loudest(45, 55)).toBe(0)
  })

  it("takes four seconds for a name it hasn't said, and is quick after that", async () => {
    await sound(spec)
    expect(waited).toEqual([4000])
    await sound(spec)
    await sound({ ...spec, name: " Red ", tracks: 2 })
    await sound({ kind: "clock", rate: "50i", level: "-18" })
    await sound({ ...spec, tracks: 99, name: "Green" })
    expect(waited).toEqual([4000])
    await sound({ ...spec, name: "Blue" })
    expect(waited).toEqual([4000, 4000])
  })

  it("tells how far a new name is, track by track, without starting it", async () => {
    await stop()
    let ready = () => {}
    await start({ wait: () => new Promise<void>((resolve) => { ready = resolve }) })
    const progress = async (what: unknown) =>
      (await v1(`/sound/progress?spec=${Buffer.from(JSON.stringify(what)).toString("base64url")}`)).json()
    expect(await progress(spec)).toStrictEqual({ progress: 0 })
    pass(9)
    expect(await progress(spec)).toStrictEqual({ progress: 0 })
    const heard = sound(spec)
    await v1("/me")
    pass(1)
    expect(await progress(spec)).toStrictEqual({ progress: 0.25 })
    pass(2.4)
    expect(await progress(spec)).toStrictEqual({ progress: 0.75 })
    pass(9)
    expect(await progress(spec)).toStrictEqual({ progress: 1 })
    expect(await progress({ kind: "clock", rate: "50i", level: "-18" })).toStrictEqual({ progress: null })
    expect((await v1("/sound/progress?spec=zz")).status).toBe(400)
    ready()
    await heard
  })

  it("keeps everyone who asks for a new name waiting, not only the first", async () => {
    await stop()
    let ready = () => {}
    await start({ wait: () => new Promise<void>((resolve) => { ready = resolve }) })
    const answered: string[] = []
    const both = ["first", "second"].map((who) => sound(spec).then(() => answered.push(who)))
    // Another answer, asked for after both, comes back while they still wait.
    await v1("/me")
    await v1("/me")
    expect(answered).toEqual([])
    ready()
    await Promise.all(both)
    expect(answered).toHaveLength(2)
  })

  it.each([
    ["a countdown", { kind: "countdown", seconds: 30, rate: "50i", level: "-18" }],
    ["a title", { kind: "clock", seconds: 30, title: "Show", rate: "50i", level: "-18" }],
    ["a colour", { ...spec, colour: "#ffffff" }],
    ["other output", { ...spec, size: "1080" }],
    ["no name", { ...spec, name: undefined }],
    ["no rate", { ...spec, rate: undefined }],
    ["too many tracks", { ...spec, tracks: 17 }],
    ["no object", null],
  ])("refuses %s", async (_, bad) => {
    const reply = await sound(bad)
    expect(reply.status).toBe(400)
    expect(reply.headers.get("cache-control")).toBe("private, no-store")
    expect((await reply.json()).error).toMatchObject({ code: "invalid", message: text })
  })

  it("refuses what it can't read", async () => {
    for (const url of ["/sound", "/sound?spec=", "/sound?spec=e30%3D", "/sound?spec=!"]) {
      expect((await v1(url)).status).toBe(400)
    }
  })
})

describe("the drawing page", () => {
  it("is a page only this site may frame, asked for again each time", async () => {
    const reply = await v1("/draw/")
    expect(Object.fromEntries(reply.headers)).toMatchObject({
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-cache",
      "x-frame-options": "SAMEORIGIN",
      "content-security-policy": "frame-ancestors 'self'",
    })
    expect(await reply.text()).toContain("Stand-in")
    const etag = reply.headers.get("etag")!
    const again = await v1("/draw/", { "If-None-Match": etag })
    expect([again.status, await again.text()]).toEqual([304, ""])
  })
})

describe("the address it prints", () => {
  it.each([
    ["127.0.0.1", "http://127.0.0.1:7781"],
    ["0.0.0.0", "http://localhost:7781"],
    ["::", "http://localhost:7781"],
    ["::1", "http://[::1]:7781"],
    ["media.example.com", "http://media.example.com:7781"],
  ])("listening on %s: %s", (host, address) => {
    expect(addressOf(host, 7781)).toBe(address)
  })
})

describe("the pages", () => {
  const page = async (url: string) => {
    const reply = await get(url)
    return [reply.status, reply.headers.get("location"), await reply.text()]
  }

  it("serves the build like the site's own server", async () => {
    expect(await page("/")).toEqual([200, null, "home"])
    expect(await page("/media/idents/")).toEqual([200, null, "idents"])
    expect(await page("/media/idents?a=1")).toEqual([301, "/media/idents/?a=1", ""])
    expect(await page("/media")).toEqual([302, "/media/idents/", ""])
    expect(await page("/media/")).toEqual([302, "/media/idents/", ""])
    expect(await page("/none")).toEqual([404, null, "no such page"])
    expect((await get("/_next/static/a.js")).headers.get("content-type")).toBe("text/javascript; charset=utf-8")
    expect((await get("/")).headers.get("x-frame-options")).toBe("DENY")
    expect((await get("/", {}, "PUT")).status).toBe(405)
  })

  it.each(["/.keep", "//example.com", "/media//idents/", "/%2e%2e/package.json", "/..%2f..%2fetc/passwd", "/%00", "/%"])(
    "has no %s", async (url) => {
      expect((await page(url))[0]).toBe(404)
    })

  it("has no mirror", async () => {
    expect(await page("/api/gh/phew-blue/website")).toEqual([404, null, '{"message":"not found"}'])
  })
})

describe("the switches", () => {
  const cookie = async (url: string, sent?: string) => {
    const reply = await get(url, sent ? { Cookie: sent } : {})
    return reply.headers.get("set-cookie")
  }

  it("are kept in a cookie, set from any address and dropped by any other word", async () => {
    expect(await cookie("/media/idents/?standin=down")).toMatch(/^standin=down; Path=\/;/)
    expect(await cookie("/media/api/v1/me?standin=slow")).toMatch(/^standin=slow;/)
    expect(await cookie("/media/idents/?standin=off")).toMatch(/^standin=;.*Max-Age=0/)
    expect(await cookie("/media/idents/", "standin=down")).toBeNull()
  })

  it("down: no service, as the site's own server says it", async () => {
    const reply = await v1("/jobs", { Cookie: "a=b; standin=down" })
    expect(reply.headers.get("cache-control")).toBe("no-store")
    await refusal(reply, 503, "unavailable")
    expect((await get("/media/idents/", { Cookie: "standin=down" })).status).toBe(200)
  })

  it("slow: every answer takes three seconds", async () => {
    await v1("/me")
    expect(waited).toEqual([])
    expect((await v1("/me", { Cookie: "standin=slow" })).status).toBe(200)
    expect(waited).toEqual([3000])
  })

  it("nospace: nothing fits", async () => {
    const full = { Cookie: "standin=nospace" }
    expect(await (await post("/estimate", ident, full)).json()).toMatchObject({ fits: false })
    await refusal(await post("/jobs", ident, full), 507, "no_space")
  })

  it("restart: what wasn't finished has failed", async () => {
    const [done, running, waiting] = [await make(), await make(), await make(long)]
    pass(11)
    await make()
    await v1("/me?standin=restart")
    expect(await cookie("/media/?standin=restart")).toMatch(/Max-Age=0/)
    expect((await job(done)).state).toBe("ready")
    expect((await job(waiting)).state).toBe("ready")
    expect(await job(running)).toStrictEqual({
      ...jobShape,
      state: "failed",
      position: 0,
      progress: null,
      finishedAt: "2026-12-24T12:00:11Z",
      file: null,
      preview: null,
      error: { code: "interrupted", message: text },
    })
    await refusal(await v1(`/jobs/${running}/file`), 409, "not_ready")
    // The lane is free again.
    const next = await make()
    pass(10)
    expect((await job(next)).state).toBe("ready")
  })

  describe("signed-out", () => {
    const out = { Cookie: "standin=signed-out" }

    it("answers reading with a redirect, and the rest with a 401 page", async () => {
      const reply = await v1("/jobs", out)
      expect([reply.status, reply.headers.get("location")]).toEqual([302, "/standin/sign-in?to=%2Fmedia%2Fapi%2Fv1%2Fjobs"])
      expect((await v1("/jobs", { ...out, Accept: "application/json" })).status).toBe(401)
      const posted = await post("/jobs", ident, out)
      expect(posted.status).toBe(401)
      expect(posted.headers.get("content-type")).toBe("text/html; charset=utf-8")
      expect(await posted.text()).toContain("<!doctype html>")
    })

    it("lets the page that was asked for it stay open, but not load again", async () => {
      expect((await get("/media/idents/?standin=signed-out")).status).toBe(200)
      expect((await get("/media/idents/", out)).headers.get("location")).toBe("/standin/sign-in?to=%2Fmedia%2Fidents%2F")
      expect((await get("/media/idents/?standin=signed-out", out)).status).toBe(302)
      expect((await get("/media/idents/?standin=off", out)).status).toBe(200)
      expect((await get("/", out)).status).toBe(200)
    })

    it("has a sign-in page that a frame can't reach into, and that leads back", async () => {
      const reply = await get("/standin/sign-in?to=%2Fmedia%2Fidents%2F", out)
      expect(reply.headers.get("content-security-policy")).toMatch(/^sandbox/)
      expect(reply.headers.get("x-frame-options")).toBeNull()
      expect(await reply.text()).toContain('href="/media/idents/?standin=off"')
      for (const to of ["https://example.com/", "//example.com/", '/media/"><script>', "/media/api/v1/jobs"]) {
        const page = await (await get(`/standin/sign-in?to=${encodeURIComponent(to)}`)).text()
        expect(page).toContain('href="/media/idents/?standin=off"')
      }
    })
  })
})

describe("with the pages' own code", () => {
  const realFetch = globalThis.fetch
  beforeEach(() => {
    // As a browser does it: relative addresses, and the Origin added.
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      realFetch(base + url, { ...init, headers: { ...init.headers, Origin: base } }))
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it("takes what every form starts with, in every preset", async () => {
    const options: Options = await api.options()
    for (const kind of ["ident", "clock", "countdown"] as Kind[]) {
      for (const { output } of options.presets) {
        const request = toRequest(kind, { ...defaults(kind), ...(kind === "ident" && { name: "Red" }) }, output)
        expect(check(request, options)).toBeNull()
        expect((await api.estimate(request)).fits).toBe(true)
        const made = await api.make(request)
        expect(made.request).toEqual(request)
        if (kind !== "countdown") expect((await realFetch(`${base}/media/api/v1/sound?spec=${soundSpec(request)}`)).status).toBe(200)
        await api.remove(made.id)
      }
    }
    const parts = toRequest("clock", { ...defaults("clock"), parts: "3", allParts: true }, options.presets[0].output)
    expect(check(parts, options)).toBeNull()
    expect((await api.estimate(parts)).fits).toBe(true)
    const set = await api.makeSet(parts)
    expect(set.jobs.map((j) => check(j.request, options))).toEqual([null, null, null])
    await api.removeSet(set.id)
    expect(await api.jobs()).toEqual({ jobs: [], cleared: [] })
    expect((await api.library()).groups).not.toEqual([])
    expect((await api.me()).user).not.toBe("")
  })

  it("is refused, down and signed out as the pages know it", async () => {
    await expect(api.remove("0000000000000000")).rejects.toMatchObject({ kind: "refused", code: "not_found" })
    await expect(api.removeSet("0000000000000000")).rejects.toMatchObject({ kind: "refused", code: "not_found" })
    const switched = (to: string) => vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      realFetch(base + url, { ...init, headers: { ...init.headers, Origin: base, Cookie: `standin=${to}` } }))
    switched("down")
    await expect(api.jobs()).rejects.toMatchObject({ kind: "down" })
    switched("signed-out")
    await expect(api.remove("0000000000000000")).rejects.toMatchObject({ kind: "signed-out" })
    switched("nospace")
    const { presets } = await api.options()
    const request = toRequest("clock", defaults("clock"), presets[0].output)
    await expect(api.make(request)).rejects.toMatchObject({ kind: "refused", code: "no_space" })
  })
})
