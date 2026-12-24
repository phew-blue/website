"use client"

import { ChevronDown } from "lucide-react"

import { cn } from "../lib/cn"

export type SelectOption<V extends string> = { value: V; label: string; disabled?: boolean }

export type SelectProps<V extends string> = {
  value: V
  options: SelectOption<V>[]
  onChange: (value: V) => void
  /** What it chooses, for screen readers (and the row's label). */
  label: string
  disabled?: boolean
  className?: string
}

/** One of many options (more than a Segmented fits): the platform's own picker, drawn in the kit's look. */
export function Select<V extends string>({ value, options, onChange, label, disabled, className }: SelectProps<V>) {
  return (
    <span className={cn("relative inline-flex max-w-full", className)}>
      <select
        data-slot="select"
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as V)}
        className="w-full appearance-none rounded-md border border-border bg-surface py-s2 pr-s6 pl-s3 text-base text-text focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-s2 size-s4 -translate-y-1/2 text-text-muted" />
    </span>
  )
}
