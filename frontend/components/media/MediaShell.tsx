"use client"

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { Banner } from "@/brand/kit/Banner"
import { LoadingText } from "@/brand/kit/LoadingText"
import { Skeleton } from "@/brand/kit/Skeleton"
import { PageHeader } from "@/components/PageHeader"
import { api, ApiError } from "@/lib/media/api"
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

export interface JobsState {
  /** Newest first. */
  list: Job[]
  cleared: Cleared[]
  add(job: Job): void
  /** Rejects if it couldn't be removed. */
  remove(id: string): Promise<void>
  refresh(): void
}

interface Media {
  options: Options
  jobs: JobsState
  /** Shows a request's failure above the page. */
  report(e: unknown): void
  /** Goes up each time the service is reached again, for asking anew for what didn't load. */
  connection: number
}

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

  const report = useCallback((e: unknown) => setTrouble(e instanceof ApiError ? e : new ApiError("down", "")), [])

  const connect = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setTrying(true)
    try {
      // The settings on screen were picked from the first options, so those stay.
      const [opts, jobs] = await Promise.all([options ?? api.options(), api.jobs()])
      setOptions(opts)
      setJobs(jobs)
      setTrouble(undefined)
      setConnection(n => n + 1)
      save(DEVICE_MARK, true)
    } catch (e) {
      report(e)
    } finally {
      busy.current = false
      setTrying(false)
    }
  }, [options, report])

  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void connect()
  }, [connect])

  // Back from signing in on another tab, or from a phone's sleep.
  useEffect(() => {
    if (!trouble) return
    const back = () => {
      if (document.visibilityState === "visible") void connect()
    }
    window.addEventListener("focus", back)
    document.addEventListener("visibilitychange", back)
    return () => {
      window.removeEventListener("focus", back)
      document.removeEventListener("visibilitychange", back)
    }
  }, [trouble, connect])

  const media = useMemo<Media | null>(() => options ? {
    options,
    report,
    connection,
    jobs: {
      list,
      cleared,
      add: job => setJobs(now => ({ ...now, jobs: [job, ...now.jobs] })),
      async remove(id) {
        await api.remove(id)
        setJobs(now => ({ ...now, jobs: now.jobs.filter(j => j.id !== id) }))
      },
      refresh: () => { api.jobs().then(setJobs, report) },
    },
  } : null, [options, report, connection, list, cleared])

  return (
    <>
      <PageHeader title="Media" />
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
          action={trouble.kind === "signed-out" ? (
            <Action asChild>
              <a href={`/media/${current}/`} target="_blank" rel="noopener">
                Sign in again<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Action>
          ) : (
            <Action onClick={connect}>{trying ? "Trying again…" : "Try again"}</Action>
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
  down: "The video service isn't answering.",
}

export function Loading() {
  return (
    <div className="section">
      <LoadingText />
      <Skeleton shape="hero" />
    </div>
  )
}
