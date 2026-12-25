"use client"

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { Banner } from "@/brand/kit/Banner"
import { ConfirmSheet } from "@/brand/kit/ConfirmSheet"
import { EmptyState } from "@/brand/kit/EmptyState"
import { List } from "@/brand/kit/ListRow"
import { ProgressBar } from "@/brand/kit/ProgressBar"
import { api, isRefusal, setUrl } from "@/lib/media/api"
import { entries, isDone, isFinished, isReady, isSet, nameOf, partOf, stage, type Entry, type JobSet } from "@/lib/media/jobs"
import { load, save } from "@/lib/media/stored"
import type { Cleared, Job } from "@/lib/media/types"
import { bytes, plural } from "@/lib/media/when"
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
  const { jobs: { list, cleared, remove, removeSet }, report } = useMedia()
  const all = entries(list)
  const id = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const [news, tellMade] = useNews(list)
  const [playing, setPlaying] = useState<string>()
  /** The job or set that is asked about, as it was then. */
  const [asked, setAsked] = useState<Entry>()
  const askedAt = useRef(0)
  /** When a press last moved the rows. */
  const movedAt = useRef(-Infinity)

  /** The button that asked, and where the focus goes if that is gone afterwards. */
  const asker = useRef<{ button: HTMLElement; onGone: () => void }>(null)

  const ask = (entry: Entry, button: HTMLElement, onGone: () => void) => {
    setAsked(entry)
    asker.current = { button, onGone }
    askedAt.current = performance.now()
  }
  const moveOn = () => heading.current?.focus({ preventScroll: true })

  const now = asked && [...all, ...list].find(e => e.id === asked.id && isSet(e) === isSet(asked))
  // What was asked about a video that is being made isn't about a finished one.
  const isAsking = now !== undefined && isDone(now) === isDone(asked!)
  // For good, or it would ask again by itself: a part that is made again takes a set back to unfinished.
  if (asked && !isAsking) setAsked(undefined)
  // The sheet gives the focus back to nothing.
  useEffect(() => {
    if (!isAsking) return
    return () => {
      const { button, onGone } = asker.current!
      if (button.isConnected) button.focus({ preventScroll: true })
      else onGone()
    }
  }, [isAsking])

  const row = (job: Job, onGone: () => void) => (
    <Row
      key={job.id}
      job={job}
      movedAt={movedAt}
      isPlaying={playing === job.id}
      onPlay={setPlaying}
      onAsk={(job, button) => ask(job, button, onGone)}
      onMadeAgain={tellMade}
      onGone={onGone}
    />
  )

  return (
    <section className={`section ${styles.videos}`} aria-labelledby={id}>
      <h2 id={id} ref={heading} tabIndex={-1}>Your videos</h2>
      <p role="status" className="sr-only">{news && <span key={news.count}>{news.text}</span>}</p>
      {list.length ? (
        <List>
          {all.map(entry => isSet(entry)
            ? <Group key={entry.id} set={entry} row={row} onAsk={(set, button) => ask(set, button, moveOn)} onGone={moveOn} />
            : row(entry, moveOn))}
        </List>
      ) : <EmptyState title="Nothing here yet." />}
      <Notices cleared={cleared} onDismiss={moveOn} />
      {isAsking && asked && (
        <ConfirmSheet
          open
          onOpenChange={() => setAsked(undefined)}
          tone="danger"
          {...isSet(now) ? questionOfSet(now) : isFinished(now)
            ? { title: `Delete “${nameOf(now)}”?`, confirmLabel: "Delete" }
            : { title: `Stop making “${nameOf(now)}”?`, confirmLabel: "Stop", cancelLabel: "Carry on" }}
          onConfirm={() => {
            // Tapped on the button that asked, not here. It closes the question again.
            if (performance.now() - askedAt.current < DOUBLE_TAP) return
            return (isSet(asked) ? removeSet : remove)(asked.id).then(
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

const questionOfSet = (set: JobSet) => isDone(set)
  ? { title: `Delete all parts of “${set.title}”?`, confirmLabel: "Delete all" }
  : {
      title: `Stop making all parts of “${set.title}”?`,
      description: set.jobs.some(isReady) && "The parts that are ready are deleted too.",
      confirmLabel: "Stop all",
      cancelLabel: "Carry on",
    }

const why = (e: unknown) => ownWords(e) ?? "Sign in again at the top of the page."

/** Shows what is true only until the service is reached again. */
function UntilConnected({ children }: { children: string }) {
  const { connection } = useMedia()
  const [before] = useState(connection)
  return connection === before && children
}

/**
 * What a screen reader hears of the list: which videos were finished or failed
 * since the last one. Of a set, which parts failed, and once that all are ready.
 * And that a part is made again, once the function given back is told of it: its
 * row can't say so, as it goes.
 */
function useNews(list: Job[]) {
  const [news, setNews] = useState<{ count: number; text: string }>()
  const [made, tellMade] = useState<Job>()
  // Counted, so that the same words about another video are heard as well.
  const say = (text: string) => setNews(now => ({ count: (now?.count ?? 0) + 1, text }))
  /** The jobs that were being made, and the sets that weren't ready. */
  const before = useRef(new Set<string>())
  useEffect(() => {
    const all = entries(list)
    const text = all.flatMap(entry => {
      const was = before.current.has(entry.id)
      if (!isSet(entry)) return was && isFinished(entry) ? `“${entry.title}” ${isReady(entry) ? "is ready" : "failed"}.` : []
      if (isReady(entry)) return was ? `All parts of “${entry.title}” are ready.` : []
      const failed = entry.jobs.filter(j => j.state === "failed" && before.current.has(j.id))
      if (!failed.length) return []
      return failed.length === 1 ? `“${nameOf(failed[0])}” failed.` : `${failed.length} parts of “${entry.title}” failed.`
    }).join(" ")
    before.current = new Set([...list.filter(j => !isFinished(j)), ...all.filter(e => isSet(e) && !isReady(e))].map(e => e.id))
    if (text) say(text)
  }, [list])
  useEffect(() => {
    // Not if it was deleted before the reply came.
    if (list.some(j => j.id === made?.id && !isFinished(j))) say(`Making “${nameOf(made!)}”.`)
  }, [made])
  return [news, tellMade] as const
}

/** Calls onGone when the element is taken off the page and had the focus. */
function useGone(element: React.RefObject<HTMLElement | null>, onGone: () => void) {
  useLayoutEffect(() => {
    const here = element.current!
    // Runs just before that.
    return () => { if (here.contains(document.activeElement)) onGone() }
  }, [])
}

interface GroupProps {
  set: JobSet
  row: (job: Job, onGone: () => void) => React.ReactNode
  /** Asks whether to delete all of it, or to stop making it. */
  onAsk: (set: JobSet, button: HTMLElement) => void
  /** It has gone, and had the focus. */
  onGone: () => void
}

/** The parts that were made together, with what can be done to all of them above. */
function Group({ set, row, onAsk, onGone }: GroupProps) {
  const { title, count, jobs } = set
  const group = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useGone(group, onGone)
  const failed = jobs.filter(j => j.state === "failed").length
  const what = `all parts of ${title}`
  const word = isDone(set) ? "Delete" : "Cancel"

  return (
    <div ref={group}>
      <div className={styles.row}>
        <div className={styles.about}>
          <h3 ref={heading} tabIndex={-1}>{title}</h3>
          <p className="muted">{jobs.length < count && `${jobs.length} of `}{plural(count, "part")}</p>
          <p className={styles.state}>
            {isReady(set)
              ? bytes(jobs.reduce((sum, j) => sum + (j.file?.bytes ?? 0), 0))
              : <span>{jobs.filter(isReady).length} of {jobs.length} ready{failed > 0 && <>, <span className="text-bad">{failed} failed</span></>}</span>}
          </p>
        </div>
        <div className={styles.actions}>
          {isReady(set) && <Download href={setUrl(set.id)} what={what} label="Download all" />}
          <Action key="remove" className={styles.remove} aria-label={`${word} ${what}`} onClick={e => onAsk(set, e.currentTarget)}>
            {word} all
          </Action>
        </div>
      </div>
      <List className={styles.parts}>
        {jobs.map(job => row(job, () => heading.current ? heading.current.focus({ preventScroll: true }) : onGone()))}
      </List>
    </div>
  )
}

interface RowProps {
  job: Job
  movedAt: React.RefObject<number>
  isPlaying: boolean
  onPlay: (id: string | undefined) => void
  /** Asks whether to delete it, or to stop making it. */
  onAsk: (job: Job, button: HTMLElement) => void
  /** This part of a set is made again, and has gone for the new one. */
  onMadeAgain: (job: Job) => void
  /** It has gone, and had the focus. */
  onGone: () => void
}

function Row({ job, movedAt, isPlaying, onPlay, onAsk, onMadeAgain, onGone }: RowProps) {
  const { jobs, connection, report } = useMedia()
  const { summary, state, startAt, file, preview } = job
  const [name, part] = [nameOf(job), partOf(job)]
  const row = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const once = useOnce()
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<{ made?: string; wrong?: string; isRefusal?: boolean }>()
  // Only a refusal is still true once the service is reached again.
  useEffect(() => setOutcome(now => now?.wrong && !now.isRefusal ? undefined : now), [connection])

  useGone(row, onGone)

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
    const again = await api.make(job.request, job.set?.id)
    if (job.set) {
      jobs.replace(job.id, again)
      onMadeAgain(again)
      return
    }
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
        <p className="font-medium">{part ? `Part ${part}` : name}</p>
        <p className="muted">{summary}</p>
        {startAt && <p className={styles.start}>Start at {startAt}</p>}
        <State job={job} />
      </div>
      <div className={styles.actions}>
        {preview && <Action ref={close} aria-label={`${isPlaying ? "Close" : "Play"} ${name}`} onClick={play}>{isPlaying ? "Close" : "Play"}</Action>}
        {file && <Download href={file.url} what={name} />}
        {state === "failed" && (
          <Action aria-label={`Make again: ${name}`} aria-disabled={busy || undefined} onClick={() => void makeAgain()}>Make again</Action>
        )}
        {/* One button whatever it is called, so that it keeps its place and the focus when the video is finished. */}
        <Action
          key="remove"
          className={styles.remove}
          aria-label={`${word} ${name}`}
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
      {preview && isPlaying && <Player ref={video} src={preview} title={name} isPart={job.lane === "long"} close={close} />}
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
        <ProgressBar key={job.state} size="s" label={null} aria-label={`${nameOf(job)}: ${words}`} value={job.progress * 100} />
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
