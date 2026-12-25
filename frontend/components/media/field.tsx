import { flushSync } from "react-dom"

import { Wrong } from "./controls"

/** What is wrong with a request, and where: "details.name", "output.tc". */
export interface Problem {
  field: string
  message: string
}

/** The message for a field, if the problem is there. */
export const messageAt = (problem: Problem | null, field: string): string | undefined =>
  problem?.field === field ? problem.message : undefined

interface Props {
  name: string
  /** Left out where the control itself shows the message. */
  problem?: Problem | null
  children: React.ReactNode
}

/** One field of a request, which focusField can find, with its problem under it. */
export function Field({ name, problem = null, children }: Props) {
  const message = messageAt(problem, name)
  return (
    <div data-field={name} className="flex scroll-my-s4 flex-col gap-s1">
      {children}
      {message && <Wrong>{message}</Wrong>}
    </div>
  )
}

/** Shows a problem at its field and goes there. False if the field isn't on the page. */
export function goToProblem(problem: Problem, onProblem: (problem: Problem) => void): boolean {
  if (!focusField(problem.field)) return false
  // At its full height, message included, before it is scrolled to.
  flushSync(() => onProblem(problem))
  return focusField(problem.field)
}

/**
 * Goes to a field of the form, opening the settings it is folded away in.
 * False if it isn't on the page. The header and the preview leave room for it:
 * see scroll-padding in Preview.module.css.
 */
export function focusField(field: string): boolean {
  const place = document.querySelector(`[data-field="${CSS.escape(field)}"]`)
  if (!place) return false
  const folded = place.closest("details:not([open])")
  // The page opens it, not the browser, and has to be done before the focus can go in.
  if (folded) flushSync(() => folded.querySelector("summary")?.click())
  const control = place.querySelector<HTMLElement>("input[aria-invalid=true]") ??
    place.querySelector<HTMLElement>("input:checked, [aria-pressed=true]") ?? place.querySelector<HTMLElement>("input, select, button")
  control?.focus({ preventScroll: true })
  place.scrollIntoView({ block: "nearest" })
  return true
}
