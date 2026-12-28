import { soundSpec } from "./details"
import type { ApiErrorBody, Estimate, FormRequest, Job, JobRequest, JobsReply, Library, Options, SetReply } from "./types"

/*
 * Every request to the video service. A call gives the service's answer or
 * throws an ApiError, whose message is fit to show and to log: it never holds
 * what was sent or answered, the service's own message aside.
 */

const BASE = "/media/api/v1"
const LIMIT = 15_000

export const DRAW_URL = `${BASE}/draw/`

/** The address of a video's sound. Throws for a countdown, which has none. */
export const soundUrl = (req: JobRequest): string => `${BASE}/sound?spec=${soundSpec(req)}`

/** The address of a ZIP with every file of a set. */
export const setUrl = (id: string): string => `${BASE}/sets/${encodeURIComponent(id)}/file`

/**
 * signed-out: the login has run out. down: no answer, or not one from the
 * service. refused: the service said no, and its message says why.
 */
type Failure = "signed-out" | "down" | "refused"

export class ApiError extends Error {
  readonly kind: Failure
  readonly code?: string
  /** The field that is wrong, like output.tc. */
  readonly field?: string

  constructor(kind: Failure, message: string, code?: string, field?: string) {
    super(message)
    this.name = "ApiError"
    this.kind = kind
    this.code = code
    this.field = field
  }
}

/** Whether the service said no, which is for whoever asked to show. */
export const isRefusal = (e: unknown): e is ApiError => e instanceof ApiError && e.kind === "refused"

const signedOut = () => new ApiError("signed-out", "Sign in again.")
const down = () => new ApiError("down", "The video service isn't available.")

type FieldType = "string" | "number" | "boolean" | "object" | "array"

/** Whether a reply has these fields. Enough to tell it from another server's JSON, not a full check. */
function has(reply: unknown, fields: Record<string, FieldType>): boolean {
  if (typeof reply !== "object" || reply === null) return false
  return Object.entries(fields).every(([key, type]) => {
    const value = (reply as Record<string, unknown>)[key]
    return type === "array" ? Array.isArray(value) : typeof value === type && value !== null
  })
}

/** Aborts when one of them does: AbortSignal.any, for browsers without it too. */
function eitherOf(...signals: AbortSignal[]): AbortSignal {
  if (AbortSignal.any) return AbortSignal.any(signals)
  const either = new AbortController()
  for (const signal of signals) {
    const stop = () => either.abort(signal.reason)
    if (signal.aborted) stop()
    else signal.addEventListener("abort", stop, { once: true })
  }
  return either.signal
}

async function send(path: string, init: RequestInit, signal?: AbortSignal): Promise<{ status: number; body: unknown }> {
  // Older browsers lack timeout. Then there is no limit, but the caller can still stop it.
  const limit = AbortSignal.timeout?.(LIMIT)
  const either = signal && limit ? eitherOf(signal, limit) : (signal ?? limit)

  let reply: Response
  let body: unknown
  try {
    // No Accept: asking for JSON changes how a lost login is answered.
    reply = await fetch(BASE + path, { ...init, redirect: "manual", signal: either })
    if (reply.type === "opaqueredirect" || reply.status === 401) throw signedOut()
    body = reply.status === 204 ? undefined : await reply.json().catch((e: unknown) => {
      // Not JSON is for the status to explain. Anything else cut the reply short.
      if (!(e instanceof SyntaxError)) throw e
    })
  } catch (e) {
    if (signal?.aborted) throw signal.reason
    throw e instanceof ApiError ? e : down()
  }
  if (reply.ok) return { status: reply.status, body }

  const error = has(body, { error: "object" }) ? (body as ApiErrorBody).error : undefined
  const { code, message, field } = has(error, { code: "string", message: "string" }) ? error! : {}
  // A full disk (507) is a refusal. Any other 5xx is the service's own trouble.
  if (code && message && (reply.status < 500 || reply.status === 507)) throw new ApiError("refused", message, code, field)
  if (reply.status === 403) throw new ApiError("refused", "You can't use the video service.", "forbidden")
  throw down()
}

async function ask<T>(path: string, fields: Record<string, FieldType>, init: RequestInit = { method: "GET" }, signal?: AbortSignal) {
  const { body } = await send(path, init, signal)
  if (!has(body, fields)) throw down()
  return body as T
}

const post = (req: FormRequest & { set?: string }): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(req),
})

async function remove(path: string): Promise<void> {
  const { status } = await send(path, { method: "DELETE" })
  if (status !== 204) throw down()
}

export const api = {
  me: () => ask<{ user: string }>("/me", { user: "string" }),

  options: () =>
    ask<Options>("/options", {
      sizes: "array",
      rates: "array",
      codecs: "array",
      allowed: "object",
      presets: "array",
      looks: "array",
      colours: "array",
      limits: "object",
    }),

  jobs: () => ask<JobsReply>("/jobs", { jobs: "array", cleared: "array" }),

  /** With the id of a set, the new job takes the place of the same part there, which failed. */
  make: (req: JobRequest, set?: string) =>
    ask<Job>("/jobs", { id: "string", state: "string", request: "object" }, post({ ...req, set })),

  /** Makes every part of a programme: all of them or, if it is refused, none. */
  makeSet: (req: FormRequest) => ask<SetReply>("/sets", { id: "string", jobs: "array" }, post(req)),

  /** Deletes a finished job; takes any other out of the queue or stops it. */
  remove: (id: string) => remove(`/jobs/${encodeURIComponent(id)}`),

  /** The same for all there is of a set. */
  removeSet: (id: string) => remove(`/sets/${encodeURIComponent(id)}`),

  /** Rejects with the signal's reason if that stops it. */
  estimate: (req: FormRequest, signal?: AbortSignal) =>
    ask<Estimate>("/estimate", { bytes: "number", seconds: "number", warn: "boolean", fits: "boolean" }, post(req), signal),

  /** How much of the sound at soundUrl(req) is made, from 0 to 1. Null if it is there at once. Asking doesn't start it. */
  soundProgress: async (req: JobRequest, signal: AbortSignal): Promise<number | null> => {
    const { body } = await send(`/sound/progress?spec=${soundSpec(req)}`, { method: "GET" }, signal)
    const { progress } = (body ?? {}) as { progress?: unknown }
    if (progress !== null && typeof progress !== "number") throw down()
    return progress
  },

  library: () => ask<Library>("/library", { groups: "array" }),
}
