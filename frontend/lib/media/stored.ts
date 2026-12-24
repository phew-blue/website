/*
 * What the media pages remember on this device. Storage can be full, blocked
 * or hold something from an older version; none of that may break a page.
 */

/** Kept as true once this device has reached the video service. The menu looks for it. */
export const DEVICE_MARK = "media.device"

export function load<T>(key: string, isValid: (v: unknown) => v is T): T | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null")
    return isValid(value) ? value : null
  } catch {
    return null
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Not remembered, then.
  }
}

export function forget(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing could have been kept either.
  }
}
