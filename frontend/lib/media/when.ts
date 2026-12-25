/* Times and sizes as the media pages count and write them. */

/**
 * When the device's clock next shows a time (HH:MM). The minute it is now
 * counts as gone, so that gives tomorrow. A time the clocks skip in spring is
 * as long after midnight as it would have been; one that comes twice in autumn
 * is the first.
 */
export function nextTime(hhmm: string, now: Date): Date {
  const [hours, minutes] = hhmm.split(":").map(Number)
  const on = (day: number) => new Date(now.getFullYear(), now.getMonth(), day, hours, minutes)
  const today = on(now.getDate())
  return today > now ? today : on(now.getDate() + 1)
}

/** Whole seconds left until target, both in milliseconds. */
export const remaining = (target: number, now: number): number => Math.max(0, Math.ceil((target - now) / 1000))

/** 0:05, 12:30, 1:00:00 */
export function clock(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  const two = (n: number) => String(n).padStart(2, "0")
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

/** 135 MB, 26.6 GB */
export function bytes(n: number): string {
  const mb = n / 1e6
  if (mb >= 999.5) return `${Number((n / 1e9).toFixed(1))} GB`
  return `${mb < 9.95 ? Number(mb.toFixed(1)) : Math.round(mb)} MB`
}

/** 1 minute, 2 minutes */
export const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? "" : "s"}`

/** about 14 minutes, about 2 hours */
export function roughly(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  return `about ${minutes < 120 ? plural(minutes, "minute") : plural(Math.round(minutes / 60), "hour")}`
}
