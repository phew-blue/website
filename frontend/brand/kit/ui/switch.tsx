"use client"

// shadcn's Switch, restyled onto the semantic tokens. Radix puts
// aria-checked on the root, so the built-in aria-checked variants style it
// without data-state arbitrary variants.
import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "../../lib/cn"

export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "group peer inline-flex h-s5 w-s6 shrink-0 items-center justify-start rounded-full border border-border bg-surface-raised p-px transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-checked:justify-end aria-checked:border-accent aria-checked:bg-accent",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-s4 rounded-full bg-text-muted shadow-sm group-aria-checked:bg-accent-text"
      />
    </SwitchPrimitive.Root>
  )
}
