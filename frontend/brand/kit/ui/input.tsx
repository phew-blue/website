// shadcn's Input, restyled onto the semantic tokens: a surface fill and a thin border (no shadow ring), the kit's
// radius (so it follows `data-corners`), and 16 px text at every width, so iOS Safari never zooms in on focus.
import * as React from "react"

import { cn } from "../../lib/cn"

/** The box every kit text control draws, without its read-only look. */
export const INPUT_BOX = "w-full rounded-md border border-border bg-surface px-s3 py-s2 text-text disabled:opacity-50"

/**
 * TextField's input since 1.21.0: INPUT_BOX with CSS `:read-only`, which also matches a disabled box. Kept as it
 * was for TextField; the bare Input uses INPUT_STATES' narrower read-only rule instead.
 */
export const INPUT_CLASS = `${INPUT_BOX} read-only:bg-surface-raised read-only:text-text-muted`

// Raised and muted only with a `readonly` attribute and not disabled: CSS `:read-only` also matches disabled boxes
// and file, colour and range inputs.
const READ_ONLY = "[&[readonly]:not(:disabled)]:bg-surface-raised [&[readonly]:not(:disabled)]:text-text-muted"

/**
 * What the bare Input adds to INPUT_BOX: the read-only look (a `readonly` box that is not disabled), the
 * 16 px text (iOS zooms on anything smaller), a muted placeholder, the kit's focus outline, a not-allowed cursor when
 * disabled, and a red border and outline while `aria-invalid` is true.
 */
export const INPUT_STATES = `${READ_ONLY} min-w-s0 text-base placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed aria-invalid:border-bad aria-invalid:focus-visible:outline-bad`

export type InputProps = React.ComponentProps<"input">

/** A bare text box, shadcn's API (`type`, every input attribute, `className` merged last). Give it a visible label or an aria-label. */
export function Input({ className, type, ...props }: InputProps) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        INPUT_BOX,
        INPUT_STATES,
        "file:mr-s2 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-text",
        className,
      )}
      {...props}
    />
  )
}
