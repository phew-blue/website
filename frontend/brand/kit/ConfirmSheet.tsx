"use client"

// "Are you sure?" as a kit Sheet, in place of the browser's window.confirm (added in 1.26.0). A bottom sheet only as
// tall as its words on phones, the side panel from sm. Escape, the X and a click outside cancel; focus starts on
// Cancel for a danger confirm (Confirm otherwise) and goes back where it was when the sheet closes. onConfirm may
// return a promise: the sheet then stays open and busy until it settles, closes when it resolves, and says it failed
// (and stays open) when it rejects.

import * as React from "react"

import { Button } from "./Button"
import { Sheet } from "./Sheet"
import { cn } from "../lib/cn"

export const CONFIRM_BUSY = "Another action is running."
export const CONFIRM_FAILED = "That didn't work. Try again."
export const CONFIRM_CANCEL = "Cancel"

// The kit button's disabled look, for a button that is aria-disabled while it keeps the focus.
const PENDING_OFF = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50"

export type ConfirmTone = "default" | "danger"

export type ConfirmSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  /** Inline content only (text, links, <b>): it is the sheet's description, rendered inside a <p> and announced with the title. */
  description?: React.ReactNode
  /** An older name for description. description wins when both are given. */
  body?: React.ReactNode
  /** The confirm button's words ("Delete", "Restart"). */
  confirmLabel: string
  /** The cancel button's words. Default "Cancel". */
  cancelLabel?: string
  /** danger: a destructive change, the kit's danger (red) button; focus starts on Cancel. */
  tone?: ConfirmTone
  /**
   * Called once per opening (a second press does nothing). Returns nothing: the sheet closes at once (and closes even
   * if it throws). Returns a promise: the sheet stays open and busy until it settles, closes once it resolves, and on
   * a rejection shows the failure and lets the person try again or cancel.
   */
  onConfirm(): void | Promise<unknown>
  /** The confirm button's words while a returned promise is pending ("Deleting…"). Default confirmLabel. */
  pendingLabel?: string
  /** The sentence shown when the promise rejects. Default CONFIRM_FAILED (the error's own message is not shown). */
  errorMessage?: (error: unknown) => React.ReactNode
  /** Something else is running: Confirm is off and the sheet says so (busyText); it stays open. */
  busy?: boolean
  busyText?: React.ReactNode
  /** More below the description (a list of what goes, a checkbox). */
  children?: React.ReactNode
}

export function ConfirmSheet({
  open,
  onOpenChange,
  title,
  description,
  body,
  confirmLabel,
  cancelLabel = CONFIRM_CANCEL,
  tone = "default",
  onConfirm,
  pendingLabel,
  errorMessage,
  busy = false,
  busyText = CONFIRM_BUSY,
  children,
}: ConfirmSheetProps) {
  // A ref, not state: two clicks in one tick both see the first one's mark.
  const pressed = React.useRef(false)
  const [confirmed, setConfirmed] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const [failure, setFailure] = React.useState<React.ReactNode>(null)
  const cancelRef = React.useRef<HTMLButtonElement>(null)
  const confirmRef = React.useRef<HTMLButtonElement>(null)
  // Bumped when this opening ends (closed, reopened or unmounted): a promise that settles after that is ignored.
  const opening = React.useRef(0)
  // Read while a promise is pending, so a parent that never set onOpenChange to a new function still closes.
  const change = React.useRef(onOpenChange)
  change.current = onOpenChange

  // Reset on every open and close, so a reopened sheet's first render (when radix takes the first focus) already has
  // Confirm on.
  React.useEffect(() => {
    pressed.current = false
    setConfirmed(false)
    setPending(false)
    setFailure(null)
    return () => {
      opening.current += 1
    }
  }, [open])

  function close(next: boolean) {
    // While the promise is pending, Escape, the X, a click outside and Cancel do nothing.
    if (!next && pending) return
    onOpenChange(next)
  }

  function confirm() {
    if (pressed.current || busy) return
    pressed.current = true
    setConfirmed(true)
    setFailure(null)
    let result: void | Promise<unknown>
    try {
      result = onConfirm()
    } catch (e) {
      // Closed even if onConfirm throws, so the sheet is never stuck open and disabled.
      onOpenChange(false)
      throw e
    }
    if (!result || typeof (result as Promise<unknown>).then !== "function") {
      onOpenChange(false)
      return
    }
    const mine = opening.current
    setPending(true)
    ;(result as Promise<unknown>).then(
      () => {
        if (mine !== opening.current) return
        setPending(false)
        change.current(false)
      },
      (e: unknown) => {
        if (mine !== opening.current) return
        pressed.current = false
        setPending(false)
        setConfirmed(false)
        setFailure(errorMessage ? errorMessage(e) : CONFIRM_FAILED)
      },
    )
  }

  const danger = tone === "danger"
  return (
    <Sheet
      open={open}
      onOpenChange={close}
      title={title}
      description={description ?? body}
      fit
      initialFocus={danger ? cancelRef : confirmRef}
      footer={
        <div data-confirm-actions className="grid grid-cols-2 gap-s2 sm:flex sm:flex-wrap sm:justify-end">
          {/* While pending both buttons are aria-disabled, not disabled: a disabled button drops the focus to the page. */}
          <Button
            ref={cancelRef}
            type="button"
            variant="secondary"
            aria-disabled={pending || undefined}
            className={PENDING_OFF}
            onClick={() => close(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            ref={confirmRef}
            type="button"
            variant={danger ? "danger" : "primary"}
            disabled={(confirmed && !pending) || busy}
            aria-disabled={pending || undefined}
            aria-busy={pending || undefined}
            className={PENDING_OFF}
            onClick={confirm}
          >
            {pending && pendingLabel ? pendingLabel : confirmLabel}
          </Button>
        </div>
      }
    >
      {children}
      {busy ? (
        <p role="status" className={cn("text-sm text-text-muted", children ? "mt-s3" : undefined)}>
          {busyText}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className={cn("text-sm text-bad", children || busy ? "mt-s3" : undefined)}>
          {failure}
        </p>
      ) : null}
    </Sheet>
  )
}

/** What confirm() takes: the sheet's words and tone, and optionally the work to do while it shows busy. */
export type ConfirmOptions = Omit<ConfirmSheetProps, "open" | "onOpenChange" | "onConfirm" | "busy" | "busyText" | "body" | "confirmLabel"> & {
  /** Default "Confirm"; name the action ("Delete") whenever you can. */
  confirmLabel?: string
  /**
   * The work itself. When given, the sheet stays open and busy until it settles; confirm() resolves true once it
   * resolves. A rejection shows the failure in the sheet (try again, or cancel: then confirm() resolves false).
   */
  onConfirm?: () => void | Promise<unknown>
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = React.createContext<ConfirmFn | null>(null)

type Ask = { id: number; options: ConfirmOptions; resolve: (ok: boolean) => void; answered: boolean }

/**
 * Renders the one ConfirmSheet that useConfirm() opens. Put it once near the root, inside the theme (it portals to
 * the body). Asking again while a confirmation is open answers the open one false and shows the new one.
 */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [ask, setAsk] = React.useState<Ask | null>(null)
  const [open, setOpen] = React.useState(false)
  const current = React.useRef<Ask | null>(null)
  const asked = React.useRef(0)

  const confirm = React.useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      current.current?.resolve(false)
      const next: Ask = { id: ++asked.current, options, resolve, answered: false }
      current.current = next
      setAsk(next)
      setOpen(true)
    })
  }, [])

  // Unmounted with a question open: answer it false rather than leave the caller waiting.
  React.useEffect(() => () => current.current?.resolve(false), [])

  // Only the current ask closes the sheet: a superseded one whose work settles late changes nothing.
  function onOpenChange(a: Ask, next: boolean) {
    if (next || current.current !== a) return
    setOpen(false)
    current.current = null
    a.resolve(a.answered)
  }

  const o = ask?.options
  const mark = (a: Ask) => {
    // answered is read when the sheet closes; a superseded ask has already been answered false.
    if (current.current === a) a.answered = true
  }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {/* Kept mounted with the last words after it closes, so the closing animation still has them. */}
      {ask && o ? (
        <ConfirmSheet
          key={ask.id}
          {...o}
          open={open}
          onOpenChange={(next) => onOpenChange(ask, next)}
          confirmLabel={o.confirmLabel ?? "Confirm"}
          onConfirm={() => {
            if (!o.onConfirm) {
              mark(ask)
              return
            }
            const r = o.onConfirm()
            if (r && typeof (r as Promise<unknown>).then === "function") {
              return (r as Promise<unknown>).then((v) => {
                mark(ask)
                return v
              })
            }
            mark(ask)
            return r
          }}
        />
      ) : null}
    </ConfirmContext.Provider>
  )
}

/**
 * The promise-style confirm: `if (!(await confirm({ title: "Delete Ann?", confirmLabel: "Delete", tone: "danger" }))) return`.
 * Needs a ConfirmProvider above it.
 */
export function useConfirm(): ConfirmFn {
  const confirm = React.useContext(ConfirmContext)
  if (!confirm) throw new Error("useConfirm needs a <ConfirmProvider> above it")
  return confirm
}
