"use client"

import { useEffect, useId, useRef, useState } from "react"

import { api, isRefusal } from "@/lib/media/api"
import { isFinished } from "@/lib/media/jobs"
import type { Estimate, FormRequest, Job } from "@/lib/media/types"
import { bytes, roughly } from "@/lib/media/when"
import { Action, Wrong } from "./controls"
import { goToProblem, type Problem } from "./field"
import { DOWN, ownWords, useMedia } from "./MediaShell"
import { useOnce } from "./useOnce"

/** How long the form has to be left alone before its size is worked out. */
const PAUSE = 400

interface Props {
  request: FormRequest
  /** What is wrong with the request, if anything. */
  check: () => Problem | null
  /** Told what to show at a field, and null when there is nothing any more. */
  onProblem: (problem: Problem | null) => void
}

/** How big the video or the set will be, and the button that has it made. */
export function MakeVideo({ request, check, onProblem }: Props) {
  const { options, jobs, connection, report, signedOut } = useMedia()
  const { parts } = request
  const key = JSON.stringify(request)
  const latest = useRef(key)
  latest.current = key

  // Each answer is kept with what it is about, and shows for nothing else.
  const [answer, setAnswer] = useState<{ key: string; estimate?: Estimate; refusal?: string }>()
  const [outcome, setOutcome] = useState<{ key: string; made?: Job[]; refusal?: string }>()
  const [sending, setSending] = useState(false)
  const once = useOnce()
  const about = useId()

  // Deleting a video, here or anywhere, makes room.
  const [deleted, setDeleted] = useState(0)
  const before = useRef(jobs.list)
  useEffect(() => {
    const gone = before.current.some(b => !jobs.list.some(j => j.id === b.id))
    before.current = jobs.list
    if (!gone) return
    setDeleted(n => n + 1)
    setOutcome(now => now?.refusal ? undefined : now)
  }, [jobs.list])

  // Not true any more once the service is reached again.
  useEffect(() => {
    setAnswer(now => now?.refusal === DOWN ? undefined : now)
    setOutcome(now => now?.refusal === DOWN ? undefined : now)
  }, [connection])

  useEffect(() => {
    if (signedOut || check()) return
    const stop = new AbortController()
    const pause = setTimeout(() => {
      api.estimate(request, stop.signal).then(
        estimate => { if (!stop.signal.aborted) setAnswer({ key, estimate }) },
        (e: unknown) => {
          if (stop.signal.aborted) return
          setAnswer({ key, refusal: ownWords(e) })
          if (!isRefusal(e)) report(e)
        },
      )
    }, PAUSE)
    return () => {
      clearTimeout(pause)
      stop.abort()
    }
    // key stands for the request, and for what check says of it.
  }, [key, connection, deleted, signedOut, report])

  const { estimate, refusal } = answer?.key === key ? answer : {}
  const isFull = estimate?.fits === false

  const make = () => once(async () => {
    if (isFull) return false
    const problem = check()
    if (problem) {
      goToProblem(problem, onProblem)
      return false
    }
    onProblem(null)
    setOutcome(undefined)
    setSending(true)
    try {
      const made = parts ? (await api.makeSet(request)).jobs : [await api.make(request)]
      jobs.add(...made)
      setOutcome({ key: latest.current, made })
      return true
    } catch (e) {
      // What has been changed since isn't the field's problem any more.
      const shown = isRefusal(e) && e.field && latest.current === key && goToProblem({ field: e.field, message: e.message }, onProblem)
      if (!shown) setOutcome({ key: latest.current, refusal: ownWords(e) })
      if (!isRefusal(e)) report(e)
      return false
    } finally {
      setSending(false)
    }
  })

  const result = outcome?.key === key ? outcome : undefined
  const isMaking = jobs.list.some(j => result?.made?.some(m => m.id === j.id) && !isFinished(j))
  return (
    <div className="flex flex-col gap-s3">
      <p id={about} className="min-h-s5 text-sm text-text-muted">
        {signedOut ? "Sign in again at the top of the page to make this."
          : estimate ? <Size {...estimate} files={parts ? "these files" : "this file"} />
          // Said once is enough.
          : refusal ? refusal !== result?.refusal && refusal
          : check() ? null : "Working out the size…"}
      </p>
      <Action
        variant="primary"
        className="w-full"
        aria-describedby={about}
        // Not disabled, which would drop the focus.
        aria-disabled={sending || isFull || undefined}
        onClick={() => void make()}
      >
        {sending ? "Sending…" : parts && parts <= options.limits.parts[1] ? `Make ${parts} videos` : "Make video"}
      </Action>
      {result?.refusal && <Wrong>{result.refusal}</Wrong>}
      {/* There from the start, or what it says later isn't heard. Empty, it takes no room. */}
      <p role="status" className="text-sm empty:-mt-s3">{isMaking && `Making “${result!.made![0].title}”.`}</p>
    </div>
  )
}

function Size({ bytes: size, seconds, warn, fits, startAt, files }: Estimate & { files: "this file" | "these files" }) {
  if (!fits) return <span role="alert" className="text-bad">There isn&apos;t room for {files}.</span>
  const words = [
    warn ? `${files === "this file" ? "This is a big file" : "These files are big"}: about ${bytes(size)}.` : `About ${bytes(size)}.`,
    `Takes ${roughly(seconds)}.`,
    startAt && `Start the video at ${startAt}.`,
  ]
  return <span className={warn ? "text-warn" : undefined}>{words.filter(Boolean).join(" ")}</span>
}
