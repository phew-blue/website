// shadcn's Button, restyled onto the semantic tokens (the tokens are in tokens.css).
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../../lib/cn"

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-s2 rounded-md border font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "border-accent bg-accent text-accent-text hover:opacity-90",
        secondary: "border-border bg-surface text-text hover:bg-surface-raised",
        ghost: "border-transparent bg-transparent text-text hover:bg-surface-raised",
        danger: "border-bad bg-surface text-bad hover:bg-surface-raised",
      },
      size: {
        s: "min-h-s6 px-s3 text-sm",
        m: "min-h-s6 px-s4 py-s2 text-base",
        icon: "size-s6",
      },
    },
    defaultVariants: { variant: "secondary", size: "m" },
  },
)

export type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button"
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
}
