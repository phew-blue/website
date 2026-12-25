"use client"

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { Banner } from "@/brand/kit/Banner"
import { ConfirmSheet } from "@/brand/kit/ConfirmSheet"
import { EmptyState } from "@/brand/kit/EmptyState"
import { List } from "@/brand/kit/ListRow"
import { ProgressBar } from "@/brand/kit/ProgressBar"
import { api, isRefusal } from "@/lib/media/api"
import { isFinished, stage } from "@/lib/media/jobs"
import { load, save } from "@/lib/media/stored"
import type { Cleared, Job } from "@/lib/media/types"
import { bytes } from "@/lib/media/when"
import { Action, Wrong } from "./controls"
import { Download } from "./Download"
import styles from "./JobList.module.css"
import { ownWords, useMedia } from "./MediaShell"
import { isConnected } from "./useClip"
import { useOnce } from "./useOnce"

/**
 * How long the second tap of a double tap can take, in milliseconds. By then
 * something else can be under the finger: a question, or the next row.
 */
const DOUBLE_TAP = 500

/** Every video there is, being made or finished, whichever page it was made on. */
export function JobList() {
  const { jobs: { list, cleared, remove }, report } = useMedia()
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const news = useNews(list)
  const [playing, setPlaying] = useState<string>()
  /** The job that is asked about, as it was then. */
  const [asked, setAsked] = useState<Job>()
  const askedAt = useRef(0)
  /** When a press last moved the rows. */
  const movedAt = useRef(-Infinity)

  /** The button that asked. */
  const asker = useRef<HTMLElement>(null)

  const ask = (job: Job, button: HTMLElement) => {
    setAsked(job)
    asker.current = button
    askedAt.current = performance.now()
  }
  const moveOn = () => heading.current?.focus({ preventScroll: true })

  const now = asked && list.find(j => j.id === asked.id)
  // What was asked about a video that is being made isn't about a finished one.
  const isAsking = now !== undefined && isFinished(now) === isFinished(asked!)
  // The sheet gives the focus back to nothing.
  useEffect(() => {
    if (!isAsking) return
    return () => {
      if (asker.current?.isConnected) asker.current.focus({ preventScroll: true })
      else moveOn()
    }
  }, [isAsking])

  return (
    <section className={`section ${styles.videos}`} aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1}>Your videos</h2>
      <p role="status" className="sr-only">{news && <span key={news.count}>{news.text}</span>}</p>
      {list.length ? (
        <List>
          {list.map(job => (
            <Row
              key={job.id}
              job={job}
              movedAt={movedAt}
              isPlaying={playing === job.id}
              onPlay={setPlaying}
              onAsk={ask}
              onGone={moveOn}
            />
          ))}
        </List>
      ) : <EmptyState title="Nothing here yet." />}
      <Notices cleared={cleared} onDismiss={moveOn} />
      {isAsking && asked && (
        <ConfirmSheet
          open
          onOpenChange={() => setAsked(undefined)}
          tone="danger"
          {...isFinished(asked)
            ? { title: `Delete “${asked.title}”?`, confirmLabel: "Delete" }
            : { title: `Stop making “${asked.title}”?`, confirmLabel: "Stop", cancelLabel: "Carry on" }}
          onConfirm={() => {
            // Tapped on the button that asked, not here. It closes the question again.
            if (performance.now() - askedAt.current < DOUBLE_TAP) return
            return remove(asked.id).then(
              () => { movedAt.current = performance.now() },
              (e: unknown) => {
                if (!isRefusal(e)) report(e)
                throw e
              },
            )
          }}
          errorMessage={e => isRefusal(e) ? why(e) : <UntilConnected>{why(e)}</UntilConnected>}
        />
      )}
    </section>
  )
}

const why = (e: unknown) => ownWords(e) ?? "Sign in again at the top of the page."

/** Shows what is true only until the service is reached again. */
function UntilConnected({ children }: { children: string }) {
  const { connection } = useMedia()
  const [before] = useState(connection)
  return connection === before && children
}

/** What a screen reader hears of the list: which videos were finished or failed since the last one. */
function useNews(list: Job[]) {
  const [news, setNews] = useState<{ count: number; text: string }>()
  const unfinished = useRef(new Set<string>())
  useEffect(() => {
    const done = list.filter(j => isFinished(j) && unfinished.current.has(j.id))
    unfinished.current = new Set(list.filter(j => !isFinished(j)).map(j => j.id))
    if (!done.length) return
    const text = done.map(j => `“${j.title}” ${j.state === "ready" ? "is ready" : "failed"}.`).join(" ")
    // Counted, so that the same words about another video are heard as well.
    setNews(now => ({ count: (now?.count ?? 0) + 1, text }))
  }, [list])
  return news
}

interface RowProps {
  job: Job
  movedAt: React.RefObject<number>
  isPlaying: boolean
  onPlay: (id: string | undefined) => void
  /** Asks whether to delete it, or to stop making it. */
  onAsk: (job: Job, button: HTMLElement) => void
  /** It has gone, and had the focus. */
  onGone: () => void
}

function Row({ job, movedAt, isPlaying, onPlay, onAsk, onGone }: RowProps) {
  const { jobs, connection, report } = useMedia()
  const { title, summary, state, startAt, file, preview } = job
  const row = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const once = useOnce()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<{ made?: string; wrong?: string; isRefusal?: boolean }>()
  // Only a refusal is still true once the service is reached again.
  useEffect(() => setOutcome(now => now?.wrong && !now.isRefusal ? undefined : now), [connection])

  useLayoutEffect(() => {
    const here = row.current!
    // Runs just before the row is taken off the page.
    return () => { if (here.contains(document.activeElement)) onGone() }
  }, [])

  const act = (what: () => Promise<{ made: string } | void>) => once(async () => {
    if (performance.now() - movedAt.current < DOUBLE_TAP) return false
    setOutcome(undefined)
    setBusy(true)
    try {
      setOutcome(await what() ?? undefined)
      movedAt.current = performance.now()
      return true
    } catch (e) {
      setOutcome({ wrong: why(e), isRefusal: isRefusal(e) })
      if (!isRefusal(e)) report(e)
      return false
    } finally {
      setBusy(false)
    }
  })
  const makeAgain = () => act(async () => {
    const again = await api.make(job.request)
    jobs.add(again)
    return { made: again.title }
  })
  const play = () => {
    if (isPlaying) return onPlay(undefined)
    // An iPhone only plays what is started in the press itself, so the video has to be there now.
    flushSync(() => onPlay(job.id))
    video.current?.play().catch(() => {}) // It has a play button of its own.
  }
  const word = isFinished(job) ? "Delete" : "Cancel"

  return (
    <div ref={row} className={styles.row}>
      <div className={styles.about}>
        <p className="font-medium">{title}</p>
        <p className="muted">{summary}</p>
        {startAt && <p className={styles.start}>Start at {startAt}</p>}
        <State job={job} />
      </div>
      <div className={styles.actions}>
        {preview && <Action ref={close} aria-label={`${isPlaying ? "Close" : "Play"} ${title}`} onClick={play}>{isPlaying ? "Close" : "Play"}</Action>}
        {file && <Download href={file.url} what={title} />}
        {state === "failed" && (
          <Action aria-label={`Make again: ${title}`} aria-disabled={busy || undefined} onClick={() => void makeAgain()}>Make again</Action>
        )}
        {/* One button whatever it is called, so that it keeps its place and the focus when the video is finished. */}
        <Action
          key="remove"
          className={styles.remove}
          aria-label={`${word} ${title}`}
          aria-disabled={busy || undefined}
          onClick={(e) => {
            if (busy) return
            if (state === "waiting") void act(() => jobs.remove(job.id))
            else onAsk(job, e.currentTarget)
          }}
        >
          {word}
        </Action>
      </div>
      {outcome?.wrong && <Wrong>{outcome.wrong}</Wrong>}
      {state === "failed" && <p role="status" className="text-sm">{outcome?.made && `Making “${outcome.made}”.`}</p>}
      {preview && isPlaying && <Player ref={video} src={preview} title={title} isPart={job.lane === "long"} close={close} />}
    </div>
  )
}

/** How far a video is: one line, so that the rows below stay where they are. */
function State({ job }: { job: Job }) {
  if (job.file) return <p className={styles.state}>{bytes(job.file.bytes)}</p>
  if (job.state === "failed") return <p className={`${styles.state} text-bad`}>{job.error?.message}</p>
  const words = stage(job)
  return (
    <div className={styles.state}>
      <span>{words}</span>
      {job.progress !== null && (
        <ProgressBar key={job.state} size="s" label={null} aria-label={`${job.title}: ${words}`} value={job.progress * 100} />
      )}
    </div>
  )
}

interface PlayerProps {
  ref: React.Ref<HTMLVideoElement>
  src: string
  title: string
  /** Whether the preview leaves out the middle. */
  isPart: boolean
  /** The button that closes it. */
  close: React.RefObject<HTMLElement | null>
}

function Player({ ref, src, title, isPart, close }: PlayerProps) {
  const { connection, report } = useMedia()
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [connection])
  if (failed) return <Wrong>The preview didn&apos;t load.</Wrong>
  return (
    <div className={styles.player}>
      <video
        ref={ref}
        src={src}
        aria-label={`Preview of ${title}`}
        controls
        playsInline
        onError={(e) => {
          // It is about to go, and the focus with it.
          if (document.activeElement === e.currentTarget) close.current?.focus({ preventScroll: true })
          setFailed(true)
          void isConnected(report)
        }}
      />
      {isPart && <p className="muted">The preview is the first and last 20 seconds</p>}
    </div>
  )
}

/** When the newest notice was given that has been dismissed. Titles aren't kept. */
const DISMISSED = "media.cleared"
const isText = (v: unknown): v is string => typeof v === "string"

const REASONS: Record<Cleared["reason"], string> = {
  count: "was cleared. Only the newest 15 are kept.",
  age: "was cleared after 30 days.",
  space: "was cleared to make room.",
}

/** Below the list, where the oldest videos were, so that it moves none of them. */
function Notices({ cleared, onDismiss }: { cleared: Cleared[]; onDismiss: () => void }) {
  const [dismissed, setDismissed] = useState(() => load(DISMISSED, isText) ?? "")
  const left = cleared.filter(c => !(Date.parse(c.at) <= Date.parse(dismissed)))
  if (!left.length) return null
  return (
    <Banner
      className={styles.cleared}
      title={left.map(({ title, at, reason }) => <span key={at + title}>{title} {REASONS[reason]}</span>)}
      onDismiss={() => {
        const newest = left.reduce((a, b) => Date.parse(b.at) > Date.parse(a.at) ? b : a).at
        setDismissed(newest)
        save(DISMISSED, newest)
        onDismiss()
      }}
    />
  )
}
