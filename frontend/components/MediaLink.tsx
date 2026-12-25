"use client"

import { useEffect, useState } from "react"

import { DEVICE_MARK, load } from "@/lib/media/stored"
import styles from "./Navigation.module.css"

/** Kept for the visit once the answer was yes. */
const KNOWN = "media.known"

/** Uses this visit's storage, unless the browser refuses it. */
function visit<T>(use: (storage: Storage) => T): T | undefined {
  try {
    return use(sessionStorage)
  } catch {
    // Nothing is kept, then.
  }
}

/**
 * The menu's Media item. Only a device that has used the section asks whether
 * its visitor is known there; any other makes no request. The last yes of the
 * visit shows the item at once, until the new answer is in. Kept free of the
 * section's own code, because every page of the site loads this.
 */
export function MediaLink() {
  const [known, setKnown] = useState(false)

  useEffect(() => {
    if (!load(DEVICE_MARK, v => v === true)) return
    if (visit(s => s.getItem(KNOWN))) setKnown(true)
    fetch("/media/api/v1/me", { redirect: "manual" }).then(
      reply => {
        const yes = reply.status === 200
        setKnown(yes)
        visit(s => yes ? s.setItem(KNOWN, "yes") : s.removeItem(KNOWN))
      },
      () => {}, // no network, so no answer: it stays as it is
    )
  }, [])

  return known && <a href="/media/idents/" className={`${styles.link} ${styles.media}`}>Media</a>
}
