import * as React from "react"

import { cn } from "../lib/cn"
import { Button } from "./Button"

export type IconButtonProps = {
  icon: React.ReactNode
  /** The accessible name and the tooltip. Say what it does: "Pause". */
  label: string
  onClick?: () => void
  tone?: "default" | "danger"
  disabled?: boolean
  /**
   * Shown but not working yet, with why in the tooltip: "Coming later". Unlike `disabled` it stays
   * focusable and hoverable (aria-disabled), so the tooltip can be read.
   */
  unavailable?: string
  /** A toggle (Filters shown or hidden): aria-pressed, and it looks pressed while on. */
  pressed?: boolean
  /** Square edges (a flush toolbar). */
  square?: boolean
  className?: string
}

/** A ghost icon button whose label is its name and tooltip. */
export function IconButton({ icon, label, onClick, tone = "default", disabled, unavailable, pressed, square, className }: IconButtonProps) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={label}
      title={unavailable ? `${label}: ${unavailable}` : label}
      aria-disabled={unavailable ? true : undefined}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={unavailable ? undefined : onClick}
      className={cn(
        tone === "danger" && "text-bad",
        pressed && "bg-surface-raised",
        square && "rounded-none",
        unavailable && "cursor-not-allowed text-text-muted opacity-50 hover:bg-transparent",
        className,
      )}
    >
      <span aria-hidden className="flex items-center justify-center">
        {React.isValidElement<{ className?: string }>(icon) ? React.cloneElement(icon, { className: cn("size-s4", icon.props.className) }) : icon}
      </span>
    </Button>
  )
}
