import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { api, ApiError, DRAW_URL, setUrl, soundUrl } from "@/lib/media/api"
import type { JobRequest } from "@/lib/media/types"
import { evs, options } from "./options"

const request: JobRequest = { kind: "ident", details: { name: "Secret title", tracks: 8 }, output: evs }
const estimate = { bytes: 1, seconds: 2, warn: false, fits: true, startAt: null }
const job = { id: "9df2c3e4da64c08e", state: "waiting", request }

const fetched = vi.fn<typeof fetch>()
const json = (status: number, body: unknown) => Response.json(body, { status })
const html = (status: number) =>
  new Response("<!doctype html><title>Secret page</title>", { status, headers: { "Content-Type": "text/html" } })
const contractError = (status: number, code: string, field?: string) =>
  json(status, { error: { code, message: "Fit to show.", ...(field && { field }) } })
/** What fetch gives for a redirect it was told not to follow. */
const opaqueRedirect = () => {
  const reply = Response.error()
  Object.defineProperty(reply, "type", { value: "opaqueredirect" })
  return reply
}

/** The error a call ends in. */
const failure = (call: Promise<unknown>): Promise<ApiError> =>
  call.then(() => expect.unreachable("it should have failed"), (e) => e)

beforeEach(() => {
  fetched.mockReset()
  vi.stubGlobal("fetch", fetched)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const calls: [string, () => Promise<unknown>, method: string, path: string, reply: unknown][] = [
  ["me", () => api.me(), "GET", "/me", { user: "sam" }],
  ["options", () => api.options(), "GET", "/options", options],
  ["jobs", () => api.jobs(), "GET", "/jobs", { jobs: [job], cleared: [] }],
  ["library", () => api.library(), "GET", "/library", { groups: [] }],
  ["make", () => api.make(request), "POST", "/jobs", job],
  ["estimate", () => api.estimate(request), "POST", "/estimate", estimate],
  ["makeSet", () => api.makeSet(request), "POST", "/sets", { id: "5e7", jobs: [job] }],
  ["removeSet", () => api.removeSet("5e7"), "DELETE", "/sets/5e7", undefined],
  ["remove", () => api.remove("9df2"), "DELETE", "/jobs/9df2", undefined],
]

describe.each(calls)("%s", (name, call, method, path, reply) => {
  const good = () => (reply === undefined ? new Response(null, { status: 204 }) : json(name.startsWith("make") ? 202 : 200, reply))

  it("asks the right address, and gives what it answers", async () => {
    fetched.mockResolvedValue(good())
    expect(await call()).toEqual(reply)
    expect(fetched).toHaveBeenCalledTimes(1)
    const [url, init] = fetched.mock.calls[0]
    expect(url).toBe(`/media/api/v1${path}`)
    expect(init).toMatchObject({ method, redirect: "manual" })
  })

  it("sends a body only with POST, and never sets Accept", async () => {
    fetched.mockResolvedValue(good())
    await call()
    const init = fetched.mock.calls[0][1]!
    const headers = Object.fromEntries(new Headers(init.headers))
    expect(headers).toEqual(method === "POST" ? { "content-type": "application/json" } : {})
    expect(init.body).toBe(method === "POST" ? JSON.stringify(request) : undefined)
  })

  it("gives up after 15 seconds", async () => {
    const limit = new AbortController()
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal)
    fetched.mockImplementation((_, init) => new Promise((_, reject) => {
      init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))
    }))
    const failed = failure(call())
    limit.abort(new DOMException("too long", "TimeoutError"))
    expect(await failed).toMatchObject({ name: "ApiError", kind: "down" })
    expect(timeout).toHaveBeenCalledWith(15_000)
  })

  it("works in a browser without AbortSignal.timeout", async () => {
    vi.stubGlobal("AbortSignal", {})
    fetched.mockResolvedValue(good())
    expect(await call()).toEqual(reply)
  })

  it.each<[string, () => Response, Partial<ApiError>]>([
    ["a redirect to the login", opaqueRedirect, { kind: "signed-out" }],
    ["a 401 with a page", () => html(401), { kind: "signed-out" }],
    ["a 401 with JSON", () => json(401, {}), { kind: "signed-out" }],
    ["no service", () => contractError(503, "unavailable"), { kind: "down" }],
    ["a 500", () => contractError(500, "failed"), { kind: "down" }],
    ["a 502 page", () => html(502), { kind: "down" }],
    ["a page where JSON should be", () => html(200), { kind: "down" }],
    ["JSON of another shape", () => json(200, { message: "hello" }), { kind: "down" }],
    ["JSON that isn't an object", () => json(200, null), { kind: "down" }],
    ["a 404 that isn't the service's", () => json(404, { message: "not found" }), { kind: "down" }],
    ["a 404 page", () => html(404), { kind: "down" }],
    ["half an error", () => json(400, { error: { code: "invalid" } }), { kind: "down" }],
    ["a refusal", () => contractError(400, "invalid", "output.tc"),
      { kind: "refused", message: "Fit to show.", code: "invalid", field: "output.tc" }],
    ["a refusal of no field", () => contractError(429, "queue_full"),
      { kind: "refused", message: "Fit to show.", code: "queue_full", field: undefined }],
    ["no room, though its status is a 5xx", () => contractError(507, "no_space"),
      { kind: "refused", message: "Fit to show.", code: "no_space" }],
    ["a 507 that isn't the service's", () => html(507), { kind: "down" }],
    ["a 403", () => contractError(403, "forbidden"), { kind: "refused", message: "Fit to show.", code: "forbidden" }],
    ["a 403 page", () => html(403), { kind: "refused", code: "forbidden" }],
  ])("tells %s", async (_, reply, expected) => {
    fetched.mockResolvedValue(reply())
    const e = await failure(call())
    expect(e).toBeInstanceOf(ApiError)
    expect({ kind: e.kind, message: e.message, code: e.code, field: e.field }).toMatchObject(expected)
  })

  it("tells a network failure", async () => {
    fetched.mockRejectedValue(new TypeError("Failed to fetch"))
    expect(await failure(call())).toMatchObject({ name: "ApiError", kind: "down" })
  })

  it("keeps what was sent and answered out of its errors", async () => {
    // A parser's own message quotes the text it failed on.
    for (const reply of [() => html(200), () => html(403), () => html(502), () => json(200, { title: "Secret title" })]) {
      fetched.mockResolvedValue(reply())
      const e = await failure(call())
      expect(`${e.stack} ${JSON.stringify(e)} ${e.cause}`).not.toContain("Secret")
    }
  })
})

describe("an estimate no longer wanted", () => {
  const cut = (signal: AbortSignal) => api.estimate(request, signal)

  it("rejects with the abort, not as down", async () => {
    const stop = new AbortController()
    fetched.mockImplementation((_, init) => new Promise((_, reject) => {
      init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))
    }))
    const failed = failure(cut(stop.signal))
    stop.abort()
    expect(await failed).toMatchObject({ name: "AbortError" })
  })

  it("does so while the reply is still arriving", async () => {
    const stop = new AbortController()
    const reply = json(200, estimate)
    vi.spyOn(reply, "json").mockImplementation(async () => {
      stop.abort()
      throw stop.signal.reason
    })
    fetched.mockResolvedValue(reply)
    expect(await failure(cut(stop.signal))).toMatchObject({ name: "AbortError" })
  })

  describe("in a browser that can't join two signals", () => {
    const limit = new AbortController()
    beforeEach(() => {
      vi.stubGlobal("AbortSignal", { timeout: () => limit.signal })
      fetched.mockImplementation((_, init) => new Promise((_, reject) => {
        const { signal } = init!
        if (signal!.aborted) reject(signal!.reason)
        signal!.addEventListener("abort", () => reject(signal!.reason))
      }))
    })

    it("still stops", async () => {
      const stop = new AbortController()
      const failed = failure(cut(stop.signal))
      stop.abort()
      expect(await failed).toMatchObject({ name: "AbortError" })
      expect(await failure(cut(stop.signal))).toMatchObject({ name: "AbortError" })
    })

    it("still has the limit", async () => {
      const failed = failure(cut(new AbortController().signal))
      limit.abort(new DOMException("too long", "TimeoutError"))
      expect(await failed).toMatchObject({ kind: "down" })
    })
  })
})

it("names the set that a job is made again for", async () => {
  fetched.mockResolvedValue(json(202, job))
  await api.make(request, "5e7")
  expect(fetched.mock.calls[0][0]).toBe("/media/api/v1/jobs")
  expect(JSON.parse(fetched.mock.calls[0][1]!.body as string)).toEqual({ ...request, set: "5e7" })
})

describe("addresses", () => {
  it("escapes an id", async () => {
    fetched.mockResolvedValue(new Response(null, { status: 204 }))
    await api.remove("../me?x")
    expect(fetched.mock.calls[0][0]).toBe("/media/api/v1/jobs/..%2Fme%3Fx")
  })

  it("has the file of a set", () => {
    expect(setUrl("a/b")).toBe("/media/api/v1/sets/a%2Fb/file")
  })

  it("has the drawing page and the sound", () => {
    expect(DRAW_URL).toBe("/media/api/v1/draw/")
    const url = soundUrl(request)
    const [path, spec] = url.split("?spec=")
    expect(path).toBe("/media/api/v1/sound")
    expect(JSON.parse(Buffer.from(spec, "base64url").toString())).toEqual({
      kind: "ident", name: "Secret title", tracks: 8, rate: "50i", level: "-18",
    })
  })
})
