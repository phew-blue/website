"use client"

import { X } from "lucide-react"
import * as React from "react"

import { INPUT_CLASS } from "./ui/input"
import { Switch } from "./ui/switch"
import { cn } from "../lib/cn"

type FieldBase = {
  label: React.ReactNode
  /** A second, muted line explaining the choice. */
  description?: React.ReactNode
  disabled?: boolean
  className?: string
}

/** An on/off setting: label on the left, switch on the right. The whole row is the label. */
export function ToggleField({
  label,
  description,
  checked,
  onChange,
  disabled,
  className,
}: FieldBase & { checked: boolean; onChange: (checked: boolean) => void }) {
  const id = React.useId()
  return (
    <div className={cn("flex items-start justify-between gap-s4 py-s2", className)}>
      <label htmlFor={id} className={cn("min-w-s0 flex-1", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
        <span className="block text-base text-text">{label}</span>
        {description && <span className="mt-s1 block text-sm text-text-muted">{description}</span>}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  )
}

// Segmented controls are an even grid: on phones a fixed number of equal
// columns (a short last row keeps the same cell size, left-aligned); from sm
// one row of equal cells. Labels are centred both ways in every cell.
const PHONE_COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2" }
// More options than this don't fit one row in a narrow column (eight
// swatches overlapped): they wrap into tiles instead, 2 a row on
// phones and 4 from sm, each label wrapping inside its tile.
const SEGMENTED_ROW_MAX = 4

export type ChoiceOption<V extends string> = { value: V; label: React.ReactNode; description?: React.ReactNode; disabled?: boolean }

/**
 * One of a few options. segmented: a row of buttons (2–4 short options); with more than four, tiles that
 * wrap (2 a row on phones, 4 from sm). list: stacked radio rows, for longer labels.
 */
export function ChoiceField<V extends string>({
  label,
  description,
  value,
  options,
  onChange,
  disabled,
  variant = "segmented",
  className,
}: FieldBase & { value: V; options: ChoiceOption<V>[]; onChange: (value: V) => void; variant?: "segmented" | "list" }) {
  const name = React.useId()
  const wrap = variant === "segmented" && options.length > SEGMENTED_ROW_MAX
  return (
    <fieldset className={cn("flex flex-col gap-s2 py-s2", className)} disabled={disabled}>
      <legend className="text-base text-text">{label}</legend>
      {description && <p className="text-sm text-text-muted">{description}</p>}
      <div
        data-choice={variant}
        data-choice-layout={variant === "segmented" ? (wrap ? "wrap" : "row") : undefined}
        className={cn(
          wrap
            ? "mt-s1 grid w-full grid-cols-2 gap-s1 rounded-md border border-border bg-surface-raised p-s1 sm:grid-cols-4"
            : variant === "segmented"
            ? cn(
                "mt-s1 grid w-full gap-s1 rounded-md border border-border bg-surface-raised p-s1 sm:inline-grid sm:w-auto sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none sm:self-start",
                PHONE_COLUMNS[options.length] ?? "grid-cols-3",
              )
            : "mt-s1 flex flex-col divide-y divide-border rounded-md border border-border",
        )}
      >
        {options.map((o) => {
          const checked = o.value === value
          return (
            <label
              key={o.value}
              data-choice-option
              className={cn(
                "relative flex cursor-pointer gap-s2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:opacity-50",
                variant === "segmented"
                  ? cn("items-center justify-center rounded-sm py-s2 text-center", wrap ? "min-w-s0 px-s2" : "px-s3", checked ? "bg-accent text-accent-text" : "text-text not-has-disabled:hover:bg-surface")
                  : cn("items-start px-s3 py-s3", checked ? "bg-surface-raised" : "not-has-disabled:hover:bg-surface-raised"),
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                disabled={o.disabled}
                onChange={() => !o.disabled && onChange(o.value)}
                className={variant === "segmented" ? "sr-only" : "mt-s1 accent-accent"}
              />
              <span data-choice-label className={cn("min-w-s0", wrap && "w-full break-words")}>
                <span className={cn("block", checked && "font-medium")}>{o.label}</span>
                {o.description && variant === "list" && <span className="mt-s1 block text-text-muted">{o.description}</span>}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** A whole number; with step (say 0.1), a number with decimals (kept to two places). */
export function NumberField({
  label,
  description,
  value,
  onChange,
  min = 0,
  max,
  disabled,
  suffix,
  step,
  className,
}: FieldBase & {
  value: number
  onChange: (value: number) => void
  min?: number
  /** The most it takes: the box's `max`, and a bigger number typed is held to it. */
  max?: number
  suffix?: React.ReactNode
  step?: number
}) {
  const id = React.useId()
  return (
    <div className={cn("flex flex-col gap-s1 py-s2", className)}>
      <label htmlFor={id} className="text-base text-text">
        {label}
      </label>
      {description && <p className="text-sm text-text-muted">{description}</p>}
      <div className="flex items-center gap-s2">
        <input
          id={id}
          type="number"
          inputMode={step ? "decimal" : "numeric"}
          step={step}
          min={min}
          max={max}
          value={Number.isFinite(value) ? value : ""}
          disabled={disabled}
          onChange={(e) => {
            const n = Math.max(min, step ? Math.round((Number(e.target.value) || 0) * 100) / 100 : Math.floor(Number(e.target.value) || 0))
            onChange(max === undefined ? n : Math.min(max, n))
          }}
          className="w-field max-w-full rounded-md border border-border bg-surface px-s3 py-s2 text-text disabled:opacity-50"
        />
        {suffix && <span className="text-sm text-text-muted">{suffix}</span>}
      </div>
    </div>
  )
}

/**
 * One labelled text box. Read-only for values the deployment sets; disabled when it can't be used at all.
 * With clearLabel, a small button empties it (not shown while it is empty, read-only or disabled).
 */
export function TextField({
  label,
  description,
  value,
  onChange,
  type = "text",
  placeholder,
  maxLength,
  readOnly,
  disabled,
  autoComplete,
  clearLabel,
  error,
  className,
}: FieldBase & {
  value: string
  onChange?: (value: string) => void
  /**
   * "time" holds "HH:mm" (24-hour). The browser reports "" while a part is
   * cleared, so a page that saves as it changes should skip saving "" unless no time is a real choice.
   */
  type?: "text" | "password" | "url" | "date" | "time"
  placeholder?: string
  maxLength?: number
  readOnly?: boolean
  autoComplete?: string
  /** The accessible name of a button that sets the value to "". */
  clearLabel?: string
  /** Why the value was refused (the server's sentence), under the box and tied to it. */
  error?: string
}) {
  const id = React.useId()
  const descId = React.useId()
  const errId = React.useId()
  const canClear = !!clearLabel && value !== "" && !readOnly && !disabled
  const describedBy = [description ? descId : null, error ? errId : null].filter(Boolean).join(" ") || undefined
  return (
    <div className={cn("flex flex-col gap-s1 py-s2", className)}>
      <label htmlFor={id} className="text-base text-text">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={type}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          readOnly={readOnly}
          disabled={disabled}
          autoComplete={autoComplete}
          spellCheck={false}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange?.(e.target.value)}
          className={cn(INPUT_CLASS, clearLabel && "pr-s6")}
        />
        {canClear && (
          <button
            type="button"
            aria-label={clearLabel}
            onClick={() => onChange?.("")}
            className="absolute inset-y-s0 right-s0 flex w-s6 items-center justify-center rounded-md text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X aria-hidden className="size-s4" />
          </button>
        )}
      </div>
      {description && (
        <p id={descId} className="text-sm text-text-muted">
          {description}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  )
}

/** A titled group of fields. */
export function FieldGroup({ title, description, children }: { title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-s1">
      <h3 id={id} className="text-sm font-semibold text-text-muted">{title}</h3>
      {description && <p className="text-sm text-text-muted">{description}</p>}
      <div className="flex flex-col divide-y divide-border">{children}</div>
    </section>
  )
}
