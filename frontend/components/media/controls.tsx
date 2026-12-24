import { useId, useLayoutEffect, useRef } from "react"

import { Button, type ButtonProps } from "@/brand/kit/Button"
import { Segmented, type SegmentedOption } from "@/brand/kit/Segmented"
import { Select } from "@/brand/kit/Select"
import { Input, type InputProps } from "@/brand/kit/ui/input"
import { cn } from "@/brand/lib/cn"

/*
 * The kit's small controls, with a label everyone can see and at least 44 px
 * (min-h-tap) to tap.
 */

interface Props<V extends string> {
  label: string
  value: V
  options: SegmentedOption<V>[]
  onChange: (value: V) => void
  disabled?: boolean
  /** Why it was refused, under it. */
  error?: string
}

/** Ties an error to one of the kit's controls, which take no such attributes themselves. */
function useError(error: string | undefined) {
  const id = useId()
  const around = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const control = around.current!.querySelector("select, [role=radiogroup]")!
    if (!error) return
    control.setAttribute("aria-invalid", "true")
    control.setAttribute("aria-describedby", id)
    return () => {
      control.removeAttribute("aria-invalid")
      control.removeAttribute("aria-describedby")
    }
  }, [error, id])
  return { around, message: error && <Wrong id={id}>{error}</Wrong> }
}

/** One of a few short options, all in sight. */
export function Choice<V extends string>({ label, error, ...props }: Props<V>) {
  const { around, message } = useError(error)
  return (
    <div ref={around} className="flex flex-col items-start gap-s1">
      {/* The kit gives the group the same name. */}
      <span aria-hidden>{label}</span>
      <Segmented label={label} className="*:min-h-tap max-phone:*:px-s2" {...props} />
      {message}
    </div>
  )
}

/** One of many options, or of long ones. */
export function Pick<V extends string>({ label, error, ...props }: Props<V>) {
  const { around, message } = useError(error)
  return (
    <div ref={around} className="flex flex-col gap-s1">
      <label className="flex flex-col gap-s1">
        <span>{label}</span>
        <Select label={label} className="[&>select]:min-h-tap" {...props} />
      </label>
      {message}
    </div>
  )
}

export interface TextProps extends Omit<InputProps, "value" | "onChange"> {
  label: string
  value: string
  onChange: (value: string) => void
  /** A muted line under the box. */
  help?: string
  /** Why it was refused, under the box. */
  error?: string
  /** What the value counts, after the box. */
  suffix?: string
}

/** Free text. What a phone would correct or fill in is left as typed. */
export function Text({ label, value, onChange, help, error, suffix, className, ...props }: TextProps) {
  const id = useId()
  const [helpId, errorId] = [`${id}-help`, `${id}-error`]
  return (
    <div className="flex flex-col gap-s1">
      <label htmlFor={id}>{label}</label>
      <div className="flex items-center gap-s2">
        <Input
          id={id}
          type="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={[help && helpId, error && errorId].filter(Boolean).join(" ") || undefined}
          className={cn("min-h-tap", className)}
          {...props}
        />
        {suffix && <span className="text-sm text-text-muted">{suffix}</span>}
      </div>
      {help && <p id={helpId} className="text-sm text-text-muted">{help}</p>}
      {error && <Wrong id={errorId}>{error}</Wrong>}
    </div>
  )
}

/** Why something was refused. */
export const Wrong = ({ id, children }: { id?: string; children: string }) => (
  <p id={id} role="alert" className="text-sm text-bad">{children}</p>
)

export const Action = ({ className, ...props }: ButtonProps) => (
  <Button className={cn("min-h-tap aria-disabled:cursor-not-allowed aria-disabled:opacity-50", className)} {...props} />
)
