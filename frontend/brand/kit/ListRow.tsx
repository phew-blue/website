"use client"

import * as React from "react"
import Link from "next/link"

import { cn } from "../lib/cn"

export type ListRowField = { label: React.ReactNode; value: React.ReactNode; key?: string }

export type ListRowProps = {
  /** The row's identity: a title, a name. */
  title: React.ReactNode
  /** Muted line(s) under the title. */
  meta?: React.ReactNode
  /** Before the title: a small image, an icon, a checkbox. */
  leading?: React.ReactNode
  /** Beside the title, e.g. a status badge. */
  badge?: React.ReactNode
  /** The row's buttons, pinned right and never truncated. */
  actions?: React.ReactNode
  /** Label/value pairs in two columns under the meta line. */
  fields?: ListRowField[]
  /** Below everything: a ProgressBar, a wider action set. */
  footer?: React.ReactNode
  /** Makes the whole row a link. */
  href?: string
  /**
   * With `href`: open it in a new tab (an outside site), with no opener (target=_blank, rel=noopener).
   * Screen readers hear "opens in a new tab". Ignored without `href`.
   */
  external?: boolean
  /** Makes the whole row a button (ignored with href). */
  onClick?: () => void
  className?: string
}

/** One item in a list: a row, or a card on a phone. */
export function ListRow({ title, meta, leading, badge, actions, fields, footer, href, external, onClick, className }: ListRowProps) {
  const interactive = Boolean(href || onClick)
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  const body = (
    <>
      <div className="flex items-start gap-s3">
        {leading && <div className="flex shrink-0 items-center">{leading}</div>}
        <div className="min-w-s0 flex-1">
          <div className="flex min-w-s0 flex-wrap items-center gap-s2">
            <span className="min-w-s0 font-medium break-words text-text">{title}</span>
            {badge}
          </div>
          {meta && <div className="mt-s1 text-sm break-words text-text-muted">{meta}</div>}
        </div>
        {actions && (
          <div data-list-row-actions className="flex shrink-0 items-center gap-s1" onClick={stop}>
            {actions}
          </div>
        )}
      </div>
      {fields && fields.length > 0 && (
        <dl className="mt-s2 grid grid-cols-2 gap-x-s3 gap-y-s1 text-sm">
          {fields.map((f, i) => (
            <div key={f.key ?? i} className="contents">
              <dt className="text-text-muted">{f.label}</dt>
              <dd className="min-w-s0 break-words text-text">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {footer && (
        <div className="mt-s3" onClick={stop}>
          {footer}
        </div>
      )}
    </>
  )
  const cls = cn("block w-full px-s4 py-s3 text-left", interactive && "cursor-pointer hover:bg-surface-raised", className)
  if (href && external) {
    return (
      <a data-list-row href={href} target="_blank" rel="noopener noreferrer" className={cls}>
        {body}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    )
  }
  if (href) {
    return (
      <Link data-list-row href={href} className={cls}>
        {body}
      </Link>
    )
  }
  if (onClick) {
    return (
      <div
        data-list-row
        role="button"
        tabIndex={0}
        className={cls}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault()
            onClick()
          }
        }}
      >
        {body}
      </div>
    )
  }
  return (
    <div data-list-row className={cls}>
      {body}
    </div>
  )
}

/** A bordered list of ListRows. */
export function List({ children, className, label }: { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <div role="list" aria-label={label} className={cn("divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface", className)}>
      {React.Children.map(children, (child) => (child ? <div role="listitem">{child}</div> : null))}
    </div>
  )
}
