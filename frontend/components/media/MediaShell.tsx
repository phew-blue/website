"use client"

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Banner } from "@/brand/kit/Banner"
import { LoadingText } from "@/brand/kit/LoadingText"
import { Skeleton } from "@/brand/kit/Skeleton"
import { PageHeader } from "@/components/PageHeader"
import { api, ApiError, isRefusal } from "@/lib/media/api"
import { isFinished, steady } from "@/lib/media/jobs"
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

/**
 * The videos. While one is being made, the list is asked for every second, on
 * the pages that show it.
 * The functions stay the same ones, so effects can depend on them.
 */
export interface JobsState {
  /** Newest first. */
  list: Job[]
  cleared: Cleared[]
  /** Puts a new job on top, or all of a new set. What the list has had already is left as the list has it, or gone. */
  add(...jobs: Job[]): void
  /** The same for a new job in the place of a failed one, whose id is given, in a set. Not if the set is gone. */
  replace(id: string, job: Job): void
  /** Deletes a finished job, and stops any other. Rejects if it couldn't. */
  remove(id: string): Promise<void>
  /** The same for all there is of a set. */
  removeSet(id: string): Promise<void>
  /** Asks for the list now, unless that is being done. */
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

/** What to say next to what was pressed. Nothing for a lost login, which is said above the page. */
export function ownWords(e: unknown): string | undefined {
  if (!(e instanceof ApiError) || e.kind === "signed-out") return undefined
  return e.kind === "down" ? DOWN : e.message
}

/** How often the list is asked for, in milliseconds: while a video is being made, and in trouble. */
const OFTEN = 1000
const SELDOM = 5000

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
  /** The latest trouble, known at once and not only after the next render. */
  const troubled = useRef<ApiError>(undefined)
  const loaded = useRef<Options>(undefined)
  /** The page came back while an attempt was under way, perhaps too late for it. */
  const cameBack = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const tryAgain = useRef<HTMLButtonElement>(null)

  /** Shows what went wrong with one of the shell's own requests. */
  const failed = useCallback((e: unknown) => {
    if (!(e instanceof ApiError)) throw e
    troubled.current = e
    setTrouble(now => now?.kind === "signed-out" ? now : e)
  }, [])

  const report = useCallback((e: unknown) => {
    if (e instanceof DOMException && e.name === "AbortError") return
    if (isRefusal(e)) throw e
    failed(e)
  }, [failed])

  /** The changes to the list made here since it was last asked for, which that answer may not know of. */
  const changes = useRef<((list: Job[]) => Job[])[]>([])
  /** Every job that has been on the list. */
  const known = useRef(new Set<string>())

  const change = useCallback((make: (list: Job[]) => Job[]) => {
    changes.current.push(make)
    setJobs(now => ({ ...now, jobs: make(now.jobs) }))
  }, [])

  const loadJobs = useCallback(async () => {
    changes.current = []
    const reply = await api.jobs()
    for (const { id } of reply.jobs) known.current.add(id)
    return { ...reply, jobs: changes.current.reduce((jobs, make) => make(jobs), reply.jobs) }
  }, [])

  /** Asks for the list, and for the options if there are none yet. An answer ends any trouble. */
  const connect = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    let before: ApiError | undefined
    try {
      do {
        cameBack.current = false
        before = troubled.current
        try {
          // The settings on screen were picked from the first options, so those stay.
          const [opts, jobs] = await Promise.all([loaded.current ?? api.options(), loadJobs()])
          setJobs(now => ({ ...jobs, jobs: steady(now.jobs, jobs.jobs) }))
          // What another request met in the meantime is newer than this answer, so that is asked again.
          if (troubled.current !== before) continue
          if (loaded.current && !before) return
          if (tryAgain.current && document.activeElement === tryAgain.current) heading.current?.focus()
          loaded.current = opts
          setOptions(opts)
          troubled.current = undefined
          setTrouble(undefined)
          setConnection(n => n + 1)
          save(DEVICE_MARK, true)
          return
        } catch (e) {
          failed(e)
          before = troubled.current
        }
      } while (cameBack.current || troubled.current !== before)
    } finally {
      busy.current = false
      setTrying(false)
    }
  }, [loadJobs, failed])

  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void connect()
  }, [connect])

  // Back from signing in on another tab, or from a phone's sleep.
  useEffect(() => {
    const back = ({ type }: Event) => {
      if (document.visibilityState !== "visible") return
      if (busy.current) cameBack.current = true
      // Another tab may have made or deleted something meanwhile.
      else if (troubled.current || type === "visibilitychange") void connect()
    }
    window.addEventListener("focus", back)
    document.addEventListener("visibilitychange", back)
    return () => {
      window.removeEventListener("focus", back)
      document.removeEventListener("visibilitychange", back)
    }
  }, [connect])

  const signedOut = trouble?.kind === "signed-out"
  const unfinished = list.some(job => !isFinished(job))
  // Without an answer there may be videos that nobody here knows of.
  const asks = trouble?.kind === "down" || (unfinished && !signedOut && current !== "sync")
  const pause = trouble ? SELDOM : OFTEN
  useEffect(() => {
    if (!asks) return
    let next: ReturnType<typeof setTimeout> | undefined
    const wait = () => {
      next = setTimeout(async () => {
        if (document.visibilityState === "visible") await connect()
        if (next) wait()
      }, pause)
    }
    wait()
    return () => {
      clearTimeout(next)
      next = undefined
    }
  }, [asks, pause, connect])

  const jobActions = useMemo(() => {
    /** Changes the list for new jobs, unless it has one of them. */
    const take = (added: Job[], make: (list: Job[]) => Job[]) => {
      const ids = added.map(j => j.id)
      // The reply came late: the list has shown these since, and may know of some that they were deleted.
      if (ids.some(id => known.current.has(id))) return
      for (const id of ids) known.current.add(id)
      change(jobs => jobs.some(j => ids.includes(j.id)) ? jobs : make(jobs))
    }
    // Gone already is as good.
    const unlessGone = (e: unknown) => { if (!isRefusal(e) || e.code !== "not_found") throw e }
    return {
      add: (...added: Job[]) => take(added, jobs => [...added, ...jobs]),
      replace: (id: string, job: Job) =>
        take([job], jobs => jobs.some(j => j.set?.id === job.set?.id) ? [job, ...jobs.filter(j => j.id !== id)] : jobs),
      async remove(id: string) {
        await api.remove(id).catch(unlessGone)
        change(jobs => jobs.filter(j => j.id !== id))
      },
      async removeSet(id: string) {
        await api.removeSet(id).catch(unlessGone)
        change(jobs => jobs.filter(j => j.set?.id !== id))
      },
      refresh: () => void connect(),
    }
  }, [change, connect])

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
            <Action
              ref={tryAgain}
              onClick={() => {
                setTrying(true)
                void connect()
              }}
            >
              {trying ? "Trying again…" : "Try again"}
            </Action>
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
