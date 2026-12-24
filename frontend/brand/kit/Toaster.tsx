"use client"

import * as React from "react"
import { CircleCheck, CircleX, Info, LoaderCircle, TriangleAlert } from "lucide-react"
import { Toaster as Sonner } from "sonner"

export { toast } from "sonner"

// Sonner's Toaster, with its colours pointed at the semantic tokens.
// Toasts sit at the bottom on every screen size. How far up comes from the CSS variable --toast-bottom, which the
// app must define (a gap, or more above a fixed bottom bar and the safe area); without it the offset is invalid.
const TOAST_OFFSET = { bottom: "var(--toast-bottom)" }

export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      offset={TOAST_OFFSET}
      mobileOffset={TOAST_OFFSET}
      icons={{
        success: <CircleCheck className="size-s4 text-ok" />,
        info: <Info className="size-s4 text-info" />,
        warning: <TriangleAlert className="size-s4 text-warn" />,
        error: <CircleX className="size-s4 text-bad" />,
        loading: <LoaderCircle className="size-s4 animate-spin text-accent" />,
      }}
      style={
        {
          "--normal-bg": "var(--surface)",
          "--normal-border": "var(--border)",
          "--normal-text": "var(--text)",
          "--border-radius": "var(--radius-md)",
          // sonner sets its own system-font stack; toasts use the app's font like everything else.
          fontFamily: "var(--font-sans)",
        } as React.CSSProperties
      }
    />
  )
}
