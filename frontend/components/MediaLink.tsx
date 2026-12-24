"use client"

import { useEffect, useState } from "react"

import { DEVICE_MARK, load } from "@/lib/media/stored"
import styles from "./Navigation.module.css"

/**
 * The menu's Media item. Only a device that has used the section asks whether
 * its visitor is known there; any other makes no request. Kept free of the
 * section's own code, because every page of the site loads this.
 */
export function MediaLink() {
  const [known, setKnown] = useState(false)

  useEffect(() => {
    if (!load(DEVICE_MARK, v => v === true)) return
    fetch("/media/api/v1/me", { redirect: "manual" }).then(
      reply => setKnown(reply.status === 200),
      () => {}, // no network: it stays hidden
    )
  }, [])

  return known && <a href="/media/idents/" className={`${styles.link} ${styles.media}`}>Media</a>
}
