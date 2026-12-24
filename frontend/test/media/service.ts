import { vi } from "vitest"

import { options } from "./options"

/** What stands for a reply: JSON to give, or one of the ways it goes wrong. */
type Reply = object | "down" | "signed-out" | "never"

const RESPONSES = {
  down: async () => Response.json({ error: { code: "unavailable", message: "No service." } }, { status: 503 }),
  "signed-out": async () => new Response("<!doctype html>", { status: 401 }),
  never: () => new Promise<Response>(() => {}),
}

/** A video service for a page under test. Change `replies` or set `all` to change its mind. */
export function fakeService() {
  const replies: Record<string, Reply> = {
    "GET /options": options,
    "GET /jobs": { jobs: [], cleared: [] },
    "GET /library": { groups: [] },
  }
  const service = {
    replies,
    /** What every request gets instead, if set. */
    all: undefined as Reply | undefined,
    fetch: vi.fn(async (url: string, init: RequestInit = {}) => {
      const asked = `${init.method ?? "GET"} ${url.replace("/media/api/v1", "")}`
      const reply = service.all ?? replies[asked]
      if (reply === undefined) return Response.json({ error: { code: "not_found", message: "No such thing." } }, { status: 404 })
      return typeof reply === "string" ? RESPONSES[reply]() : Response.json(reply)
    }),
    /** How often an address was asked for. */
    asked: (path: string) => service.fetch.mock.calls.filter(([url]) => url === `/media/api/v1${path}`).length,
  }
  vi.stubGlobal("fetch", service.fetch)
  return service
}
