import * as React from "react"

import { cn } from "../lib/cn"

/** "Loading…" while a page or panel fetches: one muted line, announced politely. */
export function LoadingText({ children = "Loading…", className }: { children?: React.ReactNode; className?: string }) {
  return (
    <p role="status" className={cn("text-sm text-text-muted", className)}>
      {children}
    </p>
  )
}
