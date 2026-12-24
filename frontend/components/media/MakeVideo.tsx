"use client"

import { useEffect, useId, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { api, ApiError, isRefusal } from "@/lib/media/api"
import type { Estimate, JobRequest } from "@/lib/media/types"
import { bytes, roughly } from "@/lib/media/when"
import { Action, Wrong } from "./controls"
import { focusField, type Problem } from "./field"
import { DOWN, useMedia } from "./MediaShell"

/** How long the form has to be left alone before its size is worked out. */
const PAUSE = 400

interface Props {
  request: JobRequest
  /** What is wrong with the request, if anything. */
  check: () => Problem | null
  /** Told what to show at a field, and null when there is nothing any more. */
  onProblem: (problem: Problem | null) => void
}

/** How big the video will be, and the button that has it made. */
export function MakeVideo({ request, check, onProblem }: Props) {
  const { jobs, connection, report, signedOut } = useMedia()
  const key = JSON.stringify(request)
  const latest = useRef(key)
  latest.current = key

  // Each answer is kept with what it is about, and shows for nothing else.
  const [answer, setAnswer] = useState<{ key: string; estimate?: Estimate; refusal?: string }>()
  const [outcome, setOutcome] = useState<{ key: string; made?: string; refusal?: string }>()
  const [sending, setSending] = useState(false)
  const busy = useRef(false)
  const about = useId()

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
  }, [key, connection, signedOut, report])

  const make = async () => {
    if (busy.current) return
    const problem = check()
    if (problem) return goTo(problem)
    onProblem(null)
    setOutcome(undefined)
    busy.current = true
    setSending(true)
    try {
      const job = await api.make(request)
      jobs.add(job)
      setOutcome({ key: latest.current, made: job.title })
    } catch (e) {
      // What has been changed since isn't the field's problem any more.
      const shown = isRefusal(e) && e.field && latest.current === key && goTo({ field: e.field, message: e.message })
      if (!shown) setOutcome({ key: latest.current, refusal: ownWords(e) })
      if (!isRefusal(e)) report(e)
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  /** False if the field isn't on the page. */
  const goTo = (problem: Problem) => {
    if (!focusField(problem.field)) return false
    // At its full height, message included, before it is scrolled to.
    flushSync(() => onProblem(problem))
    return focusField(problem.field)
  }

  const { estimate, refusal } = answer?.key === key ? answer : {}
  const result = outcome?.key === key ? outcome : undefined
  return (
    <div className="flex flex-col gap-s3">
      <p id={about} className="min-h-s5 text-sm text-text-muted">
        {signedOut ? "Sign in again at the top of the page to make this."
          : estimate ? <Size {...estimate} />
          // Said once is enough.
          : refusal ? refusal !== result?.refusal && refusal
          : check() ? null : "Working out the size…"}
      </p>
      <Action
        variant="primary"
        className="w-full"
        aria-describedby={about}
        disabled={sending || estimate?.fits === false}
        onClick={() => void make()}
      >
        {sending ? "Sending…" : "Make video"}
      </Action>
      {result?.refusal && <Wrong>{result.refusal}</Wrong>}
      <p role="status" className="text-sm empty:hidden">{result?.made && `Making “${result.made}”.`}</p>
    </div>
  )
}

function Size({ bytes: size, seconds, warn, fits, startAt }: Estimate) {
  if (!fits) return <span className="text-bad">There isn&apos;t room for this file.</span>
  const words = [
    warn ? `This is a big file: about ${bytes(size)}.` : `About ${bytes(size)}.`,
    `Takes ${roughly(seconds)}.`,
    startAt && `Start the video at ${startAt}.`,
  ]
  return <span className={warn ? "text-warn" : undefined}>{words.filter(Boolean).join(" ")}</span>
}

/** What to say by the button. A lost login is said there already. */
function ownWords(e: unknown): string | undefined {
  if (!(e instanceof ApiError) || e.kind === "signed-out") return undefined
  return e.kind === "down" ? DOWN : e.message
}
