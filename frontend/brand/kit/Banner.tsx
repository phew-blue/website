import * as React from "react"
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react"

import { cn } from "../lib/cn"
import { TONE_BORDER, TONE_TEXT } from "./tone"

export type BannerTone = "info" | "ok" | "warn" | "bad"

export type BannerProps = {
  tone?: BannerTone
  /** One line saying what is happening, in plain English. */
  title: React.ReactNode
  /** Optional detail: why, and what the app is doing about it. */
  children?: React.ReactNode
  /** A button or link, e.g. "Try again". */
  action?: React.ReactNode
  /** False for a message that sits on the page from the start, so a screen reader does not announce it as an alert. */
  announce?: boolean
  /** Shows a dismiss button. */
  onDismiss?: () => void
  className?: string
}

const ICON = { info: Info, ok: CircleCheck, warn: TriangleAlert, bad: CircleAlert }

/** A page-level message: problems, confirmations, notices. */
export function Banner({ tone = "info", title, children, action, onDismiss, announce = true, className }: BannerProps) {
  const Icon = ICON[tone]
  return (
    <div
      role={announce && (tone === "bad" || tone === "warn") ? "alert" : "status"}
      data-tone={tone}
      className={cn("flex items-start gap-s3 rounded-lg border bg-surface p-s4", TONE_BORDER[tone], className)}
    >
      <Icon aria-hidden className={cn("mt-px size-s5 shrink-0", TONE_TEXT[tone])} />
      <div className="min-w-s0 flex-1">
        <p className="font-semibold text-text">{title}</p>
        {children && <div className="mt-s1 text-sm text-text-muted">{children}</div>}
        {action && <div className="mt-s3 flex flex-wrap gap-s2">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="inline-flex size-s6 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
        >
          <X aria-hidden className="size-s4" />
        </button>
      )}
    </div>
  )
}
