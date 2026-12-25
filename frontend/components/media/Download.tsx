"use client"

import { Action } from "./controls"
import { useMedia } from "./MediaShell"

/**
 * A plain link to a file; `what` says which. Signed out, a file's address
 * leads to the login page instead, so then it opens in a new tab and this page
 * keeps what was typed.
 */
export function Download({ href, what }: { href: string; what: string }) {
  const { signedOut } = useMedia()
  return (
    <Action asChild>
      <a
        href={href}
        aria-label={`Download ${what}${signedOut ? " (opens in a new tab)" : ""}`}
        {...(signedOut && { target: "_blank", rel: "noopener" })}
      >
        Download
      </a>
    </Action>
  )
}
