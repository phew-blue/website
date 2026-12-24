"use client"

import { useEffect, useRef, useState } from "react"

import { DRAW_URL } from "@/lib/media/api"
import { loadLive, type Live } from "@/lib/media/live"
import { clock, remaining } from "@/lib/media/when"
import { Action } from "./controls"
import styles from "./LiveCountdown.module.css"
import { useDrawing } from "./useClip"

const SETUP = "/media/countdown/"
/** How long the buttons stay after a tap, a key or a move of the mouse, in milliseconds. */
const STAY = 3000

/**
 * The countdown that was started last, as large as the screen allows. It may
 * run for hours with nobody near, so once the drawing page is there it needs
 * nothing more, and nothing but the buttons ever comes over the picture.
 */
export function LiveCountdown() {
  const [live, setLive] = useState<Live | null>()
  useEffect(() => setLive(loadLive()), [])

  if (live === null) {
    return (
      <main id="main-content" className="main page section content-start justify-items-start">
        <h1>Live countdown</h1>
        <p>There&apos;s no countdown to show.</p>
        <Action asChild><a href={SETUP}>Set one up</a></Action>
      </main>
    )
  }
  return <main id="main-content" className={styles.live}>{live && <Running {...live} />}</main>
}

function Running({ target, startedAt, until, title, look, logoSize }: Live) {
  const left = useRemaining(target)
  const total = remaining(target, startedAt)
  const { clip, failed, onLoad, fail } = useDrawing()
  useAwake()

  useEffect(() => {
    try {
      clip?.countdown({ remaining: left, total, title, until, look, logoSize })
    } catch {
      fail()
    }
  }, [clip, left, total, title, until, look, logoSize, fail])

  const numbers = clock(left)
  return (
    <>
      <div role="img" aria-label={`${title ? `${title}, counting` : "Counting"} down to ${until}`} className={styles.picture}>
        {failed ? (
          // As wide as fits, whether that is 0:05 or 12:00:00.
          <span className={styles.numbers} style={{ fontSize: `${Math.min(30, 160 / numbers.length)}cqw` }}>{numbers}</span>
        ) : (
          // A frame swallows taps, which are for the buttons. Hidden until it is known to be the drawing page.
          <iframe
            onLoad={onLoad}
            src={DRAW_URL}
            title="Countdown"
            tabIndex={-1}
            className={styles.frame}
            style={{ pointerEvents: "none", opacity: clip ? 1 : 0 }}
          />
        )}
      </div>
      <Buttons />
    </>
  )
}

/** Whole seconds left until target, by the device's clock. A timer that is late, or a sleep, puts it out only until it fires. */
function useRemaining(target: number): number {
  const [left, setLeft] = useState(() => remaining(target, Date.now()))
  useEffect(() => {
    let next: ReturnType<typeof setTimeout> | undefined
    const look = () => {
      clearTimeout(next)
      const now = Date.now()
      const seconds = remaining(target, now)
      setLeft(seconds)
      // Until the moment when it is one less.
      if (seconds > 0) next = setTimeout(look, target - (seconds - 1) * 1000 - now)
    }
    const back = () => { if (document.visibilityState === "visible") look() }
    look()
    document.addEventListener("visibilitychange", back)
    return () => {
      clearTimeout(next)
      document.removeEventListener("visibilitychange", back)
    }
  }, [target])
  return left
}

/** Keeps the screen on while the page is seen, where the browser can and will. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let gone = false
    // It is let go whenever the page is hidden, so it is asked for again on the way back.
    const ask = async () => {
      if (document.visibilityState !== "visible") return
      try {
        lock = await navigator.wakeLock?.request("screen")
        if (gone) void lock?.release()
      } catch {
        // The screen may go dark, then. The countdown is still right.
      }
    }
    void ask()
    document.addEventListener("visibilitychange", ask)
    return () => {
      gone = true
      document.removeEventListener("visibilitychange", ask)
      void lock?.release()
    }
  }, [])
}

/** Out of sight until there is somebody, but always there for a keyboard or a screen reader. */
function Buttons() {
  const bar = useRef<HTMLDivElement>(null)
  const shown = useSomebody(bar)
  const [canFill, setCanFill] = useState(false)
  const [isFull, setIsFull] = useState(false)

  useEffect(() => {
    // Not there on an iPhone.
    setCanFill(document.fullscreenEnabled === true)
    const look = () => setIsFull(Boolean(document.fullscreenElement))
    look()
    document.addEventListener("fullscreenchange", look)
    return () => document.removeEventListener("fullscreenchange", look)
  }, [])

  return (
    <div ref={bar} data-shown={shown} className={styles.buttons}>
      {canFill && (
        <Action
          onClick={(e) => {
            // With the focus on it, the buttons would stay over the picture.
            e.currentTarget.blur()
            const change = isFull ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: "hide" })
            change.catch(() => {}) // It is as large as it was, then.
          }}
        >
          {isFull ? "Leave full screen" : "Full screen"}
        </Action>
      )}
      <Action asChild><a href={SETUP}>Close</a></Action>
    </div>
  )
}

/** Whether somebody has just tapped, pressed a key or moved the mouse, or has the focus inside the element. */
function useSomebody(element: React.RefObject<HTMLElement | null>): boolean {
  const [here, setHere] = useState(false)
  useEffect(() => {
    let leave: ReturnType<typeof setTimeout> | undefined
    const show = () => {
      setHere(true)
      clearTimeout(leave)
      // With the focus here they stay. Losing it is one of the events, and starts this again.
      leave = setTimeout(() => { if (!element.current?.contains(document.activeElement)) setHere(false) }, STAY)
    }
    let place: string | undefined
    const move = ({ pointerType, screenX, screenY }: PointerEvent) => {
      // A finger's own click tells of it. Any earlier, a button would come up under the finger and be pressed.
      if (pointerType === "touch") return
      // Browsers tell of a move also when only the page has changed under the mouse.
      const now = `${screenX} ${screenY}`
      if (place !== undefined && place !== now) show()
      place = now
    }
    const events = ["click", "keydown", "focusin", "focusout"] as const
    events.forEach((name) => window.addEventListener(name, show))
    window.addEventListener("pointermove", move)
    return () => {
      clearTimeout(leave)
      events.forEach((name) => window.removeEventListener(name, show))
      window.removeEventListener("pointermove", move)
    }
  }, [element])
  return here
}
