"use client"

import { Check } from "lucide-react"
import * as React from "react"

import { cn } from "../lib/cn"

export type CheckboxProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Beside the box; the whole row is the label. */
  label: React.ReactNode
  /** A second, muted line. */
  description?: React.ReactNode
  disabled?: boolean
  className?: string
}

/** A rounded square with an accent-filled tick, for "pick any of these" (a switch is for on and off). A real checkbox underneath, so keyboard and screen readers work. */
export function Checkbox({ checked, onChange, label, description, disabled, className }: CheckboxProps) {
  return (
    <label className={cn("flex items-start gap-s3 py-s1", disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer", className)}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        data-slot="checkbox-box"
        className="mt-px flex size-s5 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-accent-text transition-colors peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-accent peer-checked:[&>svg]:opacity-100"
      >
        <Check className="size-s4 opacity-0" strokeWidth={3} />
      </span>
      <span className="min-w-s0">
        <span className="block text-base text-text">{label}</span>
        {description && <span className="mt-s1 block text-sm text-text-muted">{description}</span>}
      </span>
    </label>
  )
}
