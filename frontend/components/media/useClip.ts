import { useCallback, useEffect, useState } from "react"

import { api, isRefusal } from "@/lib/media/api"
import type { Bar, JobRequest, LogoSize } from "@/lib/media/types"
import type { Problem } from "./field"
import { useMedia } from "./MediaShell"

/** What the service's drawing page can do. */
interface Clip {
  /** Resolves once its fonts are there. */
  ready: Promise<unknown>
  prepare(what: JobRequest & { soundSeconds?: number }): Prepared
  /** Draws one frame of what was prepared. */
  show(frame: number): void
  /** Draws a countdown with this many seconds left, of `total`. */
  countdown(what: { remaining: number; total: number; title: string; until: string; look: string; bar: Bar; logoSize: LogoSize }): void
}
export type Prepared = { frames: number; fps: number } | { error: Problem }

/** How long the drawing page may take, in milliseconds. */
const LIMIT = 10_000

/**
 * Looks for the reason when a frame or a sound failed, as neither tells. True
 * if it wasn't the login or the service; those two are shown above the page.
 */
export const isConnected = (report: (e: unknown) => void): Promise<boolean> =>
  api.me().then(
    () => true,
    (e: unknown) => {
      if (isRefusal(e)) return true
      report(e)
      return false
    },
  )

/**
 * The drawing page in a frame, which is to be on the page unless this has
 * failed. It tries again when asked. Needs nothing but that page.
 */
export function useDrawing(onFail?: () => void) {
  const [clip, setClip] = useState<Clip | "failed">()
  const failed = clip === "failed"

  const fail = useCallback(() => {
    setClip("failed")
    onFail?.()
  }, [onFail])
  const retry = useCallback(() => setClip(now => (now === "failed" ? undefined : now)), [])

  const onLoad = (e: React.SyntheticEvent<HTMLIFrameElement>) => {
    const frame = e.currentTarget
    // Once it has been taken off the page, nothing about it counts.
    const unlessGone = (then: () => void) => () => { if (frame.isConnected) then() }
    try {
      // The login page, on another site, throws here. An error page has no clip.
      const { clip: drawing } = frame.contentWindow as unknown as { clip: Clip }
      drawing.ready.then(unlessGone(() => setClip(drawing)), unlessGone(fail))
    } catch {
      fail()
    }
  }

  useEffect(() => {
    if (clip) return
    const late = setTimeout(fail, LIMIT)
    return () => clearTimeout(late)
  }, [clip, fail])

  return { clip: failed ? undefined : clip, failed, onLoad, fail, retry }
}

/** The same inside a MediaShell: it finds out why it failed, and tries again when the service is reached again. */
export function useClip() {
  const { connection, report } = useMedia()
  const drawing = useDrawing(useCallback(() => void isConnected(report), [report]))
  const { retry } = drawing
  useEffect(retry, [connection, retry])
  return drawing
}
