"use client"

import * as React from "react"

import { cn } from "../lib/cn"

export type TabItem = { id: string; label: string }

/** A segmented row of tabs (Overview, Details, History). Arrow keys move between them. */
/** The ids a Tabs with this idPrefix gives its tabs and the panel they control. */
export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`
export const panelId = (prefix: string) => `${prefix}-panel`

export function Tabs({
  tabs,
  value,
  onChange,
  label = "Sections",
  idPrefix,
}: {
  tabs: TabItem[]
  value: string
  onChange: (id: string) => void
  label?: string
  /** Wires aria-controls to `panelId(idPrefix)`; the panel should be labelled by `tabId(idPrefix, value)`. */
  idPrefix?: string
}) {
  const current = tabs.some((t) => t.id === value) ? value : tabs[0]?.id
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const raw = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null
    if (raw === null) return
    e.preventDefault()
    const n = (raw + tabs.length) % tabs.length
    onChange(tabs[n].id)
    ;(e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus()
  }
  return (
    <div role="tablist" aria-label={label} className="flex gap-s1 rounded-md bg-surface-raised p-s1">
      {tabs.map((t, i) => {
        const on = t.id === current
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={idPrefix ? tabId(idPrefix, t.id) : undefined}
            aria-controls={idPrefix ? panelId(idPrefix) : undefined}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "min-h-s6 flex-1 rounded-sm px-s3 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent",
              on ? "bg-surface font-semibold text-text" : "text-text-muted hover:text-text",
            )}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}
