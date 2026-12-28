"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { DRAW_URL } from "@/lib/media/api"
import { loadLive, type Live } from "@/lib/media/live"
import { clock, remaining } from "@/lib/media/when"
import { Action } from "./controls"
import styles from "./LiveCountdown.module.css"
import { useDrawing } from "./useClip"

const SETUP = "/media/countdown/"
/** How long the buttons stay after a tap, a key or a move of the mouse, in milliseconds. */
const STAY = 3000
/** The system may take a lock back at once, each time. It is asked for no more often than this by itself, in milliseconds. */
const PAUSE = 1000

/**
 * The countdown that was started last, as large as the screen allows. It may
 * run for hours with nobody near, so once the drawing page is there it needs
 * nothing more, and nothing comes over the picture but the buttons, and at the
 * start perhaps a line that a tap is needed to keep the screen on. "Show it live"
 * comes here within the same document, so leaving has to undo everything.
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
  return live ? <Running {...live} /> : <main id="main-content" className={styles.live} />
}

function Running({ target, startedAt, until, title, look, bar = "drain", logoSize }: Live) {
  const left = useRemaining(target)
  const total = remaining(target, startedAt)
  const { clip, failed, onLoad, fail } = useDrawing()
  const stage = useRef<HTMLElement>(null)
  const buttons = useRef<HTMLDivElement>(null)
  const [shown, show] = useSomebody(stage, buttons)
  /** Whether to say that a tap is needed. */
  const [isAsking, setIsAsking] = useState(false)
  useAwake(stage, useCallback((needsTap) => {
    setIsAsking(needsTap)
    if (needsTap) show()
  }, [show]))
  useEffect(() => { if (!shown) setIsAsking(false) }, [shown])

  useEffect(() => {
    try {
      clip?.countdown({ remaining: left, total, title, until, look, bar, logoSize })
    } catch {
      fail()
    }
  }, [clip, left, total, title, until, look, bar, logoSize, fail])

  const numbers = clock(left)
  return (
    <main id="main-content" ref={stage} className={styles.live}>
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
      <div ref={buttons} data-shown={shown} className={styles.buttons}>
        {isAsking && <p className={styles.line}>Tap to keep the screen on.</p>}
        <Buttons />
      </div>
    </main>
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

/**
 * Keeps the screen on while the page is seen, where the browser can and will.
 * Some only do after a tap in this document, so every tap and key asks again
 * while it isn't kept on. `tell` hears whether a tap is needed: true only if
 * the first try was refused.
 */
function useAwake(stage: React.RefObject<HTMLElement | null>, tell: (needsTap: boolean) => void) {
  useEffect(() => {
    if (!navigator.wakeLock) return
    const place = stage.current!
    let lock: WakeLockSentinel | undefined
    let isAsking = false
    /** Somebody tapped, or the page came back, while an answer was awaited. */
    let again = false
    let isStart = true
    let gone = false
    let later: ReturnType<typeof setTimeout> | undefined

    const ask = async () => {
      if (gone || (lock && !lock.released) || document.visibilityState !== "visible") return
      if (isAsking) {
        again = true
        return
      }
      isAsking = true
      again = false
      try {
        const got = await navigator.wakeLock.request("screen")
        if (gone) return void got.release().catch(() => {})
        keep(got)
      } catch {
        // The screen may go dark, then. The countdown is still right.
        if (!gone && isStart && !again && document.visibilityState === "visible") {
          isStart = false
          tell(true)
        }
      } finally {
        isAsking = false
      }
      if (again) void ask()
    }
    const keep = (got: WakeLockSentinel) => {
      isStart = false
      tell(false)
      lock = got
      const since = performance.now()
      // The system takes it back when the page is hidden, and may at any time.
      const lost = () => {
        if (gone || lock !== got) return
        clearTimeout(later)
        const wait = since + PAUSE - performance.now()
        if (wait > 0) later = setTimeout(ask, wait)
        else void ask()
      }
      if (got.released) lost()
      else got.addEventListener("release", lost)
    }
    const press = () => {
      isStart = false
      tell(false)
      void ask()
    }

    void ask()
    place.addEventListener("click", press)
    window.addEventListener("keydown", press)
    document.addEventListener("visibilitychange", ask)
    return () => {
      gone = true
      clearTimeout(later)
      place.removeEventListener("click", press)
      window.removeEventListener("keydown", press)
      document.removeEventListener("visibilitychange", ask)
      lock?.release().catch(() => {})
    }
  }, [stage, tell])
}

/** The bar they are in is out of sight until there is somebody, but always there for a keyboard or a screen reader. */
function Buttons() {
  const [canFill, setCanFill] = useState(false)
  const [isFull, setIsFull] = useState(false)

  useEffect(() => {
    // Not there on an iPhone.
    setCanFill(document.fullscreenEnabled === true)
    const look = () => setIsFull(Boolean(document.fullscreenElement))
    look()
    document.addEventListener("fullscreenchange", look)
    return () => {
      document.removeEventListener("fullscreenchange", look)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])

  return (
    <>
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
      {/* The focus goes here too: the browser may bring this page back as it was. */}
      <Action asChild><a href={SETUP} onClick={e => e.currentTarget.blur()}>Close</a></Action>
    </>
  )
}

/**
 * Whether somebody has just tapped, pressed a key or moved the mouse, or has
 * the focus inside the bar. The function makes it so for as long as a tap does.
 */
function useSomebody(stage: React.RefObject<HTMLElement | null>, bar: React.RefObject<HTMLElement | null>) {
  const [here, setHere] = useState(false)
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = useCallback(() => {
    setHere(true)
    clearTimeout(leave.current)
    // With the focus here they stay. Losing it is one of the events, and starts this again.
    leave.current = setTimeout(() => { if (!bar.current?.contains(document.activeElement)) setHere(false) }, STAY)
  }, [bar])

  useEffect(() => {
    const place = stage.current!
    let last: string | undefined
    const move = ({ pointerType, screenX, screenY }: PointerEvent) => {
      // A finger's own click tells of it. Any earlier, a button would come up under the finger and be pressed.
      if (pointerType === "touch") return
      // Browsers tell of a move also when only the page has changed under the mouse.
      const now = `${screenX} ${screenY}`
      if (last !== undefined && last !== now) show()
      last = now
    }
    // Not on the window: an iPhone sends a click only to what listens below the body.
    place.addEventListener("click", show)
    const events = ["keydown", "focusin", "focusout"] as const
    events.forEach((name) => window.addEventListener(name, show))
    window.addEventListener("pointermove", move)
    return () => {
      clearTimeout(leave.current)
      place.removeEventListener("click", show)
      events.forEach((name) => window.removeEventListener(name, show))
      window.removeEventListener("pointermove", move)
    }
  }, [stage, show])
  return [here, show] as const
}
