"use client"

import * as React from "react"

import { cn } from "../lib/cn"

export type SegmentedOption<V extends string> = { value: V; label: string; disabled?: boolean }

export type SegmentedProps<V extends string> = {
  value: V
  options: SegmentedOption<V>[]
  onChange: (value: V) => void
  /** What it chooses, for screen readers. */
  label: string
  disabled?: boolean
  className?: string
}

/**
 * Two to five short choices in one row. Labels never wrap. On a phone it fills the row. More choices, or long ones, are a Select.
 */
export function Segmented<V extends string>({ value, options, onChange, label, disabled, className }: SegmentedProps<V>) {
  const name = React.useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-slot="segmented"
      className={cn("inline-flex shrink-0 gap-px rounded-md border border-border bg-surface-raised p-px max-phone:flex max-phone:w-full", disabled && "opacity-50", className)}
    >
      {options.map((o) => {
        const checked = o.value === value
        return (
          <label
            key={o.value}
            data-choice-option
            className={cn(
              "relative flex cursor-pointer items-center justify-center rounded-sm px-s3 py-s2 text-center text-sm whitespace-nowrap has-focus-visible:outline-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:opacity-50 max-phone:flex-1",
              checked ? "bg-accent font-semibold text-accent-text" : "text-text not-has-disabled:hover:bg-surface",
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={checked}
              disabled={disabled || o.disabled}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        )
      })}
    </div>
  )
}
