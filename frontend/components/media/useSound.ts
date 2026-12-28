import { useCallback, useEffect, useRef, useState } from "react"

import { api, soundUrl } from "@/lib/media/api"
import { check } from "@/lib/media/details"
import type { JobRequest } from "@/lib/media/types"
import { goToProblem, type Problem } from "./field"
import { useMedia } from "./MediaShell"
import { isConnected } from "./useClip"

/** How often to ask how far a sound is that is still being made, in milliseconds. */
const ASK = 1000

/**
 * The sound of a request, for an audio element with these events. It stops at
 * any change to the request. What keeps it from playing is shown at its field
 * by onProblem, or else said here.
 */
export function useSound(request: JobRequest, onProblem?: (problem: Problem) => void) {
  const { options, report } = useMedia()
  const audio = useRef<HTMLAudioElement>(null)
  const [on, setOn] = useState(false)
  /** Its length, once it is heard. */
  const [seconds, setSeconds] = useState<number>()
  const [said, setSaid] = useState("")
  /** How much of it is made, while that is waited for and the service can tell. */
  const [progress, setProgress] = useState<number>()
  /** Goes up at each start and stop. What an earlier one still has to say doesn't count. */
  const turn = useRef(0)

  const stop = useCallback(() => {
    turn.current++
    setOn(false)
    setSeconds(undefined)
    setSaid("")
    const element = audio.current
    if (!element?.hasAttribute("src")) return
    element.pause()
    // Without these two it would go on fetching.
    element.removeAttribute("src")
    element.load()
  }, [])

  const failed = async (which: number) => {
    if (which !== turn.current) return
    stop()
    const now = turn.current
    if (await isConnected(report) && now === turn.current) setSaid("The sound didn't load. Try again.")
  }

  /** For the click itself: an iPhone plays nothing that was started any later. */
  const play = () => {
    const problem = check(request, options)
    // The file settings can be wrong and still have a sound.
    if (problem?.field.startsWith("details.")) {
      if (!onProblem || !goToProblem(problem, onProblem)) setSaid(problem.message)
      return
    }
    const element = audio.current!
    const which = ++turn.current
    element.src = soundUrl(request)
    element.play().catch(() => failed(which))
    setOn(true)
    setSaid("Getting the sound ready. A new name can take half a minute.")
  }

  const key = JSON.stringify(request)
  useEffect(() => stop, [key, stop])

  const isAwaited = on && seconds === undefined
  useEffect(() => {
    if (!isAwaited) return
    const over = new AbortController()
    let next: ReturnType<typeof setTimeout>
    const ask = async () => {
      // Only a nicety: without an answer the wait is as it was, and what is wrong shows when the sound fails.
      const made = await api.soundProgress(request, over.signal).catch(() => null)
      if (over.signal.aborted) return
      setProgress(made ?? undefined)
      if (made !== null) next = setTimeout(ask, ASK)
    }
    next = setTimeout(ask, ASK)
    return () => {
      over.abort()
      clearTimeout(next)
      setProgress(undefined)
    }
  }, [isAwaited, key])

  const events = {
    onPlaying: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      setSeconds(e.currentTarget.duration)
      setSaid("")
    },
    // At the end, or by the phone itself, for a call. Not when it has been started again since.
    onPause: (e: React.SyntheticEvent<HTMLAudioElement>) => { if (e.currentTarget.paused) stop() },
    onError: (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (e.currentTarget.hasAttribute("src")) void failed(turn.current)
    },
  }
  return { audio, events, on, seconds, said, progress, play, stop }
}
