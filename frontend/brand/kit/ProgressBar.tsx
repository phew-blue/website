import * as React from "react"

import { cn } from "../lib/cn"
import { TONE_FILL, type Tone } from "./tone"

export type ProgressBarProps = {
  /** 0–100. Omit for "working on it" with no known amount. */
  value?: number
  /** What is progressing, read by screen readers and shown above the bar. */
  label: React.ReactNode
  /** Shown on the right, e.g. "3 of 8 steps". Defaults to the percentage. */
  valueText?: React.ReactNode
  /** Defaults to the accent colour; pass a status tone when the bar is a status. */
  tone?: Tone | "accent"
  /** s: bar only (label visually hidden). xs: the same bar at 4px, for overlays on art. m: label and value above the bar. */
  size?: "xs" | "s" | "m"
  /** Names the bar itself for screen readers (`aria-label` on the progressbar), e.g. "Upload, how far through". At sizes s and xs it also hides the visually hidden label and value, so they are not read twice. Without it the markup is as before. */
  "aria-label"?: string
  className?: string
}

export function ProgressBar({ value, label, valueText, tone = "accent", size = "m", "aria-label": ariaLabel, className }: ProgressBarProps) {
  const known = typeof value === "number" && Number.isFinite(value)
  const pct = known ? Math.min(100, Math.max(0, value)) : 0
  const shown = valueText ?? (known ? `${Math.round(pct)}%` : "Working on it")
  return (
    <div className={cn("flex flex-col gap-s1", className)}>
      <div aria-hidden={ariaLabel && size !== "m" ? true : undefined} className={cn("flex items-baseline justify-between gap-s2 text-sm", size !== "m" && "sr-only")}>
        <span className="truncate text-text">{label}</span>
        <span className="shrink-0 text-text-muted tabular-nums">{shown}</span>
      </div>
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? Math.round(pct) : undefined}
        aria-valuetext={typeof shown === "string" ? shown : undefined}
        className={cn(size === "xs" ? "h-s1" : "h-s2", "w-full overflow-hidden rounded-full bg-surface-raised")}
      >
        <div
          className={cn("h-full rounded-full", tone === "accent" ? "bg-accent" : TONE_FILL[tone], !known && "w-1/3 animate-pulse")}
          style={known ? { width: `${pct}%` } : undefined}
        />
      </div>
    </div>
  )
}
