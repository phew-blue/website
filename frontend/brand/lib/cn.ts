import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// tailwind-merge must know the kit's token scales, or it treats
// `text-sm` and `text-text-muted` as the same group and drops one, or keeps
// both `gap-s4` and `gap-s0` so the wrong one wins. The lists below name every scale name any app of the kit
// may define; not all of them are in every tokens.css. Add a name here when a token is added.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: ["bg", "surface", "surface-raised", "text", "text-muted", "border", "accent", "accent-text", "accent-2", "ok", "warn", "bad", "info"],
      spacing: ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "bar", "tap", "sheet-close", "header", "col-num", "col-badge", "col-date", "col-name", "panel", "tile-disc", "thumb-w", "thumb-h", "face", "play-badge", "banner", "preview-wide-w", "preview-wide-h", "preview-tall-w", "preview-tall-h", "unit", "gap"],
      text: ["xs", "sm", "base", "lg", "xl", "2xl"],
      radius: ["sm", "md", "lg", "xl", "full"],
      container: ["poster-thumb", "poster-shelf", "backdrop", "field", "poster-min", "setting-label", "drawer", "sidebar", "reading", "sheet", "content"],
      font: ["sans", "mono"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
