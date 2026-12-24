"use client"

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Banner } from "@/brand/kit/Banner"
import { LoadingText } from "@/brand/kit/LoadingText"
import { Skeleton } from "@/brand/kit/Skeleton"
import { PageHeader } from "@/components/PageHeader"
import { api, ApiError, isRefusal } from "@/lib/media/api"
import { DEVICE_MARK, save } from "@/lib/media/stored"
import type { Cleared, Job, JobsReply, Options } from "@/lib/media/types"
import { Action } from "./controls"
import styles from "./MediaShell.module.css"

const TABS = [
  { id: "idents", label: "Idents" },
  { id: "clock", label: "Clock" },
  { id: "countdown", label: "Countdown" },
  { id: "sync", label: "Sync checks" },
] as const

/** The functions stay the same ones, so effects can depend on them. */
export interface JobsState {
  /** Newest first. */
  list: Job[]
  cleared: Cleared[]
  /** Puts a job on top, or in the place of the same job. */
  add(job: Job): void
  /** Rejects if it couldn't be removed. */
  remove(id: string): Promise<void>
  refresh(): void
}

interface Media {
  options: Options
  jobs: JobsState
  /**
   * Takes a request that failed for lack of a login or of an answer, and says
   * so above the page. Ignores one that was stopped. Throws anything else
   * back: a refusal is for whoever asked to show, and the rest is a bug.
   */
  report(e: unknown): void
  signedOut: boolean
  /** Goes up each time the service is reached again, for asking anew for what didn't load. */
  connection: number
}

export const DOWN = "The video service isn't answering."

const MediaContext = createContext<Media | null>(null)

/** What the shell knows, for the components inside it. */
export function useMedia(): Media {
  const media = use(MediaContext)
  if (!media) throw new Error("useMedia needs a MediaShell around it")
  return media
}

/**
 * What every media page has in common: the heading, the tabs, and the
 * connection to the service. Once that has been made, the page inside stays
 * as it is whatever happens to the connection, so nothing typed is lost.
 */
export function MediaShell({ current, children }: { current: (typeof TABS)[number]["id"]; children: React.ReactNode }) {
  const [options, setOptions] = useState<Options>()
  const [{ jobs: list, cleared }, setJobs] = useState<JobsReply>({ jobs: [], cleared: [] })
  const [connection, setConnection] = useState(0)
  const [trouble, setTrouble] = useState<ApiError>()
  const [trying, setTrying] = useState(false)
  const busy = useRef(false)
  /** Whether there is trouble, known at once and not only after the next render. */
  const troubled = useRef(false)
  /** The page came back while an attempt was under way, perhaps too late for it. */
  const cameBack = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const tryAgain = useRef<HTMLButtonElement>(null)

  /** Shows what went wrong with one of the shell's own requests. */
  const failed = useCallback((e: unknown) => {
    if (!(e instanceof ApiError)) throw e
    troubled.current = true
    setTrouble(now => now?.kind === "signed-out" ? now : e)
  }, [])

  const report = useCallback((e: unknown) => {
    if (e instanceof DOMException && e.name === "AbortError") return
    if (isRefusal(e)) throw e
    failed(e)
  }, [failed])

  /** Every change to the list made here, for a list that was asked for before it. */
  const changes = useRef<((list: Job[]) => Job[])[]>([])

  const change = useCallback((make: (list: Job[]) => Job[]) => {
    changes.current.push(make)
    setJobs(now => ({ ...now, jobs: make(now.jobs) }))
  }, [])

  const loadJobs = useCallback(async () => {
    const before = changes.current.length
    const reply = await api.jobs()
    const since = changes.current.slice(before)
    return { ...reply, jobs: since.reduce((jobs, make) => make(jobs), reply.jobs) }
  }, [])

  const connect = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setTrying(true)
    try {
      do {
        cameBack.current = false
        try {
          // The settings on screen were picked from the first options, so those stay.
          const [opts, jobs] = await Promise.all([options ?? api.options(), loadJobs()])
          if (tryAgain.current && document.activeElement === tryAgain.current) heading.current?.focus()
          setOptions(opts)
          setJobs(jobs)
          troubled.current = false
          setTrouble(undefined)
          setConnection(n => n + 1)
          save(DEVICE_MARK, true)
          return
        } catch (e) {
          failed(e)
        }
      } while (cameBack.current)
    } finally {
      busy.current = false
      setTrying(false)
    }
  }, [options, loadJobs, failed])

  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void connect()
  }, [connect])

  // Back from signing in on another tab, or from a phone's sleep.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible") return
      if (busy.current) cameBack.current = true
      else if (troubled.current) void connect()
    }
    window.addEventListener("focus", back)
    document.addEventListener("visibilitychange", back)
    return () => {
      window.removeEventListener("focus", back)
      document.removeEventListener("visibilitychange", back)
    }
  }, [connect])

  const jobActions = useMemo(() => ({
    add: (job: Job) => change(jobs =>
      jobs.some(j => j.id === job.id) ? jobs.map(j => j.id === job.id ? job : j) : [job, ...jobs]),
    async remove(id: string) {
      await api.remove(id)
      change(jobs => jobs.filter(j => j.id !== id))
    },
    refresh: () => { loadJobs().then(setJobs, failed) },
  }), [change, loadJobs, failed])

  const signedOut = trouble?.kind === "signed-out"
  const media = useMemo<Media | null>(
    () => options ? { options, report, signedOut, connection, jobs: { list, cleared, ...jobActions } } : null,
    [options, report, signedOut, connection, list, cleared, jobActions],
  )

  return (
    <>
      <PageHeader title="Media" heading={heading} />
      <nav aria-label="Media" className={styles.tabs}>
        {TABS.map(({ id, label }) => (
          <a key={id} href={`/media/${id}/`} className={styles.tab} aria-current={id === current ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {trouble && (
        <Banner
          tone="warn"
          className={styles.trouble}
          title={TITLES[trouble.kind] ?? trouble.message}
          action={signedOut ? (
            <Action asChild>
              <a href={`/media/${current}/`} target="_blank" rel="noopener">
                Sign in again<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Action>
          ) : (
            <Action ref={tryAgain} onClick={connect}>{trying ? "Trying again…" : "Try again"}</Action>
          )}
        />
      )}
      {media && <MediaContext value={media}>{children}</MediaContext>}
      {!media && !trouble && <Loading />}
    </>
  )
}

/** A refusal has the service's own words instead. */
const TITLES: Partial<Record<ApiError["kind"], string>> = {
  "signed-out": "You've been signed out.",
  down: DOWN,
}

export function Loading() {
  return (
    <div className="section">
      <LoadingText />
      <Skeleton shape="hero" />
    </div>
  )
}
