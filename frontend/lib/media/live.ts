import { isTime, type Forms } from "./details"
import { load, save } from "./stored"
import type { Bar, LogoSize } from "./types"
import { nextTime } from "./when"

/** A countdown that is shown live. Both moments are in milliseconds, so a reload carries on with the same ones. */
export interface Live {
  target: number
  startedAt: number
  /** HH:MM */
  until: string
  title: string
  look: string
  /** Not there if it was started before this could be chosen. */
  bar?: Bar
  logoSize: LogoSize
}

const LIVE = "media.live"
const LOGO_SIZES: unknown[] = ["s", "m", "l", "none"] satisfies LogoSize[]

function isLive(v: unknown): v is Live {
  if (typeof v !== "object" || v === null) return false
  const { target, startedAt, until, title, look, bar, logoSize } = v as Record<string, unknown>
  return Number.isFinite(target) && Number.isFinite(startedAt) && (startedAt as number) < (target as number) &&
    typeof until === "string" && isTime(until) && typeof title === "string" && typeof look === "string" &&
    (bar === undefined || bar === "drain" || bar === "fill") && LOGO_SIZES.includes(logoSize)
}

/** Starts one now, for the live page to find. Its title is kept with it: the page couldn't show it otherwise. */
export function startLive({ until, title, look, bar, logoSize }: Forms["countdown"]): void {
  const now = new Date()
  const live: Live = { target: nextTime(until, now).getTime(), startedAt: now.getTime(), until, title: title.trim(), look, bar, logoSize }
  save(LIVE, live)
}

/** The one that was started last, if any. */
export const loadLive = (): Live | null => load(LIVE, isLive)
