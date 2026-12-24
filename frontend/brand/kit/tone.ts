// The one place a status tone becomes classes. Every kit component that shows
// a tone uses these, so "what warn looks like" is decided once.
export type Tone = "ok" | "warn" | "bad" | "info" | "neutral"

export const TONE_TEXT: Record<Tone, string> = {
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  info: "text-info",
  neutral: "text-text-muted",
}

export const TONE_BORDER: Record<Tone, string> = {
  ok: "border-ok",
  warn: "border-warn",
  bad: "border-bad",
  info: "border-info",
  neutral: "border-border",
}

export const TONE_FILL: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  info: "bg-info",
  neutral: "bg-text-muted",
}
