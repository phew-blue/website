import * as React from "react"
import { ChevronRight } from "lucide-react"

export type DisclosureProps = {
  summary: React.ReactNode
  /** Open at first (uncontrolled). */
  defaultOpen?: boolean
  /** Told each time it opens or closes. */
  onToggle?: (open: boolean) => void
  /**
   * Controlled: open when true. Clicking the summary (or Enter or Space on it) asks `onOpenChange` and changes
   * nothing until the parent passes the new `open`.
   */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** false: no border, rounding or surface of its own, for a disclosure inside a card. Default true. */
  card?: boolean
  children: React.ReactNode
}

/** A native details element: a group that opens to its items. */
export function Disclosure({ summary, defaultOpen, onToggle, open, onOpenChange, card = true, children }: DisclosureProps) {
  const controlled = open !== undefined
  return (
    <details
      open={controlled ? open : defaultOpen}
      onToggle={onToggle ? (e) => onToggle(e.currentTarget.open) : undefined}
      className={card ? "group rounded-lg border border-border bg-surface" : "group"}
    >
      {/* display:flex on the summary also removes Safari's marker, so no vendor selector is needed. */}
      <summary
        onClick={
          controlled
            ? (e) => {
                e.preventDefault()
                onOpenChange?.(!open)
              }
            : undefined
        }
        className="flex cursor-pointer list-none items-center gap-s2 px-s4 py-s3 text-base text-text focus-visible:outline-2 focus-visible:outline-accent"
      >
        <ChevronRight aria-hidden className="size-s4 shrink-0 text-text-muted transition-transform group-open:rotate-90" />
        <span className="min-w-s0 flex-1">{summary}</span>
      </summary>
      <div className="border-t border-border">{children}</div>
    </details>
  )
}
