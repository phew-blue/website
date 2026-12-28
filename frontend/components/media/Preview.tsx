"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { ProgressBar } from "@/brand/kit/ProgressBar"
import { DRAW_URL } from "@/lib/media/api"
import { check } from "@/lib/media/details"
import type { JobRequest } from "@/lib/media/types"
import { Action } from "./controls"
import type { Problem } from "./field"
import { useMedia } from "./MediaShell"
import styles from "./Preview.module.css"
import { useClip, type Prepared } from "./useClip"
import { useSound } from "./useSound"

interface Props {
  request: JobRequest
  sound: boolean
  /** Told what to show at a field when that keeps the sound from playing. Without it, the preview says so itself. */
  onProblem?: (problem: Problem) => void
}

/** The picture of a video, moving, and its sound if it has one. */
export function Preview({ request, sound, onProblem }: Props) {
  const key = JSON.stringify(request)
  const place = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLDivElement>(null)
  const { options } = useMedia()
  const { clip, failed, onLoad, fail, retry } = useClip()
  const { audio, events, on, seconds, said, progress, play, stop } = useSound(request, onProblem)
  const visible = useVisible(place)
  const still = useStill()
  const [prepared, setPrepared] = useState<Prepared>()

  // An ident is as long as its voice, which only the sound itself knows.
  const soundSeconds = request.kind === "ident" ? seconds : undefined
  useEffect(() => {
    if (!clip) return
    try {
      setPrepared(clip.prepare({ ...request, ...(soundSeconds && { soundSeconds }) }))
    } catch {
      fail() // not worth losing the form for
    }
  }, [clip, key, soundSeconds])

  // The drawing knows the fields, but not the boxes of the form: minutes, where it counts seconds.
  const inOwnWords = ({ field, message }: Problem) => {
    const own = check(request, options)
    return own?.field === field ? own.message : message
  }

  const heard = seconds !== undefined
  const started = useRef<number>(undefined)
  useEffect(() => {
    if (!clip || !prepared || "error" in prepared || !visible) return
    const { frames, fps } = prepared
    if (still && !heard) return clip.show(Math.floor(frames / 2))
    let last = -1
    const draw = (now: number) => {
      started.current ??= now
      const at = heard ? audio.current!.currentTime : (now - started.current) / 1000
      const next = Math.floor(at * fps) % frames
      if (next !== last) clip.show(next)
      last = next
      id = requestAnimationFrame(draw)
    }
    let id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [clip, prepared, visible, still, heard, audio])

  return (
    <div className={styles.preview} ref={place}>
      <div ref={picture} role="group" aria-label="Preview" tabIndex={-1} className={styles.picture}>
        {!failed && (
          // A frame swallows taps, and would stop a finger from scrolling the page.
          <iframe onLoad={onLoad} src={DRAW_URL} title="Preview" tabIndex={-1} className={styles.frame} style={{ pointerEvents: "none" }} />
        )}
        {failed && <Failed retry={retry} picture={picture} />}
        {!failed && prepared && "error" in prepared && <p className={styles.cover}>{inOwnWords(prepared.error)}</p>}
      </div>
      {sound && (
        <div className={styles.sound}>
          <Action className="max-[899px]:w-full max-[899px]:px-s2" onClick={on ? stop : play}>{on ? "Stop" : "Play with sound"}</Action>
          <div className={styles.waiting}>
            <p role="status" className={styles.said}>{said}</p>
            {progress !== undefined && <ProgressBar size="s" label={null} aria-label="Getting the sound ready" value={progress * 100} />}
          </div>
        </div>
      )}
      <audio ref={audio} {...events} />
    </div>
  )
}

/** Over the picture until it is tried again, by a press or by itself. The focus then stays at the picture. */
function Failed({ retry, picture }: { retry: () => void; picture: React.RefObject<HTMLElement | null> }) {
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const [from, to] = [button.current, picture.current]
    // Runs just before the button is taken off the page.
    return () => { if (document.activeElement === from) to?.focus({ preventScroll: true }) }
  }, [picture])
  return (
    <div className={styles.cover}>
      <p role="status">The preview didn&apos;t load.</p>
      <Action ref={button} onClick={retry}>Try again</Action>
    </div>
  )
}

/** Whether the element is on screen, in a page that is too. */
function useVisible(element: React.RefObject<Element | null>): boolean {
  const [onScreen, setOnScreen] = useState(false)
  const [open, setOpen] = useState(true)
  useEffect(() => {
    const seen = new IntersectionObserver(entries => setOnScreen(entries.at(-1)!.isIntersecting))
    seen.observe(element.current!)
    const look = () => setOpen(document.visibilityState === "visible")
    look()
    document.addEventListener("visibilitychange", look)
    return () => {
      seen.disconnect()
      document.removeEventListener("visibilitychange", look)
    }
  }, [element])
  return onScreen && open
}

/** Whether the visitor prefers a still picture. */
function useStill(): boolean {
  const [still, setStill] = useState(false)
  useEffect(() => {
    const less = matchMedia("(prefers-reduced-motion: reduce)")
    const look = () => setStill(less.matches)
    look()
    less.addEventListener("change", look)
    return () => less.removeEventListener("change", look)
  }, [])
  return still
}
