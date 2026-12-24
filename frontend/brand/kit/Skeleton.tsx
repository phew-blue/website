import { cn } from "../lib/cn"

export type SkeletonProps = {
  /** poster: a 2:3 frame with a title line. row: a thumbnail and two lines. face: a round avatar and a name. line: one text line. hero: a backdrop block. */
  shape?: "poster" | "row" | "face" | "line" | "hero"
  /** How many to draw. */
  count?: number
  className?: string
}

const BLOCK = "motion-safe:animate-pulse bg-surface-raised"

function One({ shape }: { shape: NonNullable<SkeletonProps["shape"]> }) {
  switch (shape) {
    case "poster":
      return (
        <div data-skeleton="poster" aria-hidden className="flex w-poster-shelf shrink-0 flex-col gap-s2">
          <div className={cn(BLOCK, "aspect-2/3 w-full rounded-md")} />
          <div className={cn(BLOCK, "h-s3 w-3/4 rounded-sm")} />
        </div>
      )
    case "row":
      return (
        <div data-skeleton="row" aria-hidden className="flex items-start gap-s3 border-b border-border py-s2">
          <div className={cn(BLOCK, "h-thumb-h w-thumb-w shrink-0 rounded-sm")} />
          <div className="flex flex-1 flex-col gap-s2 pt-s1">
            <div className={cn(BLOCK, "h-s3 w-3/4 rounded-sm")} />
            <div className={cn(BLOCK, "h-s3 w-1/2 rounded-sm")} />
          </div>
        </div>
      )
    case "face":
      return (
        <div data-skeleton="face" aria-hidden className="flex w-tile-disc shrink-0 flex-col items-center gap-s1">
          <div className={cn(BLOCK, "size-face rounded-full")} />
          <div className={cn(BLOCK, "h-s3 w-3/4 rounded-sm")} />
        </div>
      )
    case "hero":
      return <div data-skeleton="hero" aria-hidden className={cn(BLOCK, "h-(--container-backdrop) w-full rounded-lg")} />
    case "line":
      return <div data-skeleton="line" aria-hidden className={cn(BLOCK, "h-s3 w-full rounded-sm")} />
  }
}

/** A grey placeholder while a page loads: still for people who prefer less motion, hidden from screen readers (the page says "Loading" itself). */
export function Skeleton({ shape = "line", count = 1, className }: SkeletonProps) {
  const flow = shape === "poster" || shape === "face" ? "flex items-start gap-s3 overflow-hidden" : "flex flex-col"
  return (
    <div className={cn(flow, className)}>
      {Array.from({ length: count }, (_, i) => (
        <One key={i} shape={shape} />
      ))}
    </div>
  )
}
