"use client"

import { Minus, Plus } from "lucide-react"

import { cn } from "../lib/cn"

export type StepperProps = {
  value: number
  min: number
  max: number
  /** How much a press adds or takes (default 1). */
  step?: number
  /** Shown after the number ("days", "items"), joined with a non-breaking space so the two stay on one line. */
  unit?: string
  /** What it sets, for screen readers ("Quantity"). */
  label: string
  onChange: (value: number) => void
  disabled?: boolean
  className?: string
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** A number with minus and plus buttons and its unit: the one control for a whole number in a range. Never goes outside min and max. */
export function Stepper({ value, min, max, step = 1, unit, label, onChange, disabled, className }: StepperProps) {
  const v = clamp(value, min, max)
  const btn =
    "flex size-s6 items-center justify-center text-text hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="stepper"
      className={cn("inline-flex shrink-0 items-center overflow-hidden rounded-md border border-border bg-surface text-sm", className)}
    >
      <button type="button" aria-label={`Decrease ${label}`} disabled={disabled || v <= min} onClick={() => onChange(clamp(v - step, min, max))} className={btn}>
        <Minus aria-hidden className="size-s4" />
      </button>
      <span data-slot="stepper-value" aria-live="polite" className="min-w-face border-x border-border bg-surface-raised px-s3 py-s1 text-center tabular-nums text-text">
        {unit ? `${v} ${unit}` : String(v)}
      </span>
      <button type="button" aria-label={`Increase ${label}`} disabled={disabled || v >= max} onClick={() => onChange(clamp(v + step, min, max))} className={btn}>
        <Plus aria-hidden className="size-s4" />
      </button>
    </div>
  )
}
