"use client"

import * as React from "react"

import {
  Sheet as SheetRoot,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "./ui/sheet"

export type SheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  /** auto (default): bottom sheet on phones, right-hand panel from the sm breakpoint. left: a drawer from the left edge. */
  side?: "auto" | "left" | "right" | "bottom"
  /** Pinned at the bottom: the Save/Cancel buttons. */
  footer?: React.ReactNode
  /**
   * false: only the sheet's own buttons close it (no Escape, no click outside, no X), for a panel
   * holding something that is lost once it closes (a key shown once).
   */
  dismissible?: boolean
  /** The body. Optional: a confirmation may be only its title, description and footer. */
  children?: React.ReactNode
  /**
   * 1.26.0: a bottom sheet (side auto on phones, or bottom) only as tall as its content, up to the screen less the
   * top gap, for a short panel such as a confirmation. The side panel from sm is unchanged.
   */
  fit?: boolean
  /** 1.26.0: what takes focus when the sheet opens (radix focuses the first focusable element otherwise). */
  initialFocus?: React.RefObject<HTMLElement | null>
}

// The bottom sheet's top-s6 becomes top-auto (tailwind-merge drops top-s6; sm:top-s0 stays), capped below the top gap;
// from sm the auto side panel is full height again (sm:max-h-none).
const FIT_BOTTOM = "top-auto max-h-[calc(100dvh-var(--spacing-s6))]"
const FIT_AUTO = `${FIT_BOTTOM} sm:max-h-none`

/** A panel over the page for details and editing. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  side = "auto",
  footer,
  dismissible = true,
  children,
  fit = false,
  initialFocus,
}: SheetProps) {
  return (
    <SheetRoot open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        showCloseButton={dismissible}
        onEscapeKeyDown={dismissible ? undefined : (e) => e.preventDefault()}
        onInteractOutside={dismissible ? undefined : (e) => e.preventDefault()}
        onOpenAutoFocus={
          initialFocus
            ? (e) => {
                if (!initialFocus.current) return
                e.preventDefault()
                initialFocus.current.focus()
              }
            : undefined
        }
        className={!fit ? undefined : side === "auto" ? FIT_AUTO : side === "bottom" ? FIT_BOTTOM : undefined}
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : <SheetDescription className="sr-only">{title}</SheetDescription>}
        </SheetHeader>
        <div className="flex-1 px-s4">{children}</div>
        {footer && <SheetFooter>{footer}</SheetFooter>}
      </SheetContent>
    </SheetRoot>
  )
}
