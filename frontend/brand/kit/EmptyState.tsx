import * as React from "react"

import { cn } from "../lib/cn"

export type EmptyStateProps = {
  /** Headline, e.g. "Nothing here yet". */
  title: React.ReactNode
  /** Why it is empty, or what to do next. */
  description?: React.ReactNode
  /** Shown above the title (block variant only); tinted muted. */
  icon?: React.ReactNode
  /** A call to action under the text. */
  action?: React.ReactNode
  /** block: centred and roomy, for an empty page or panel. inline: one muted line inside a list or tile. */
  variant?: "block" | "inline"
  className?: string
}

/** Placeholder for an empty list, tile or page. */
export function EmptyState({ title, description, icon, action, variant = "block", className }: EmptyStateProps) {
  if (variant === "inline") {
    return (
      <div className={cn("py-s2 text-sm text-text-muted", className)}>
        <p>{title}</p>
        {description && <p className="mt-s1 text-xs">{description}</p>}
        {action && <div className="mt-s2">{action}</div>}
      </div>
    )
  }
  return (
    <div className={cn("flex flex-col items-center px-s4 py-s6 text-center", className)}>
      {icon && <div className="mb-s3 text-text-muted">{icon}</div>}
      <p className="text-base font-medium text-text">{title}</p>
      {description && <p className="mt-s1 max-w-reading text-sm text-text-muted">{description}</p>}
      {action && <div className="mt-s4 flex justify-center gap-s2">{action}</div>}
    </div>
  )
}
