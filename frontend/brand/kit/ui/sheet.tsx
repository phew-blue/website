"use client"

// shadcn/ui's Sheet, restyled onto the semantic tokens. Sides are
// a variant map rather than data-side arbitrary variants.
import * as React from "react"
import { Dialog as SheetPrimitive } from "radix-ui"
import { cva, type VariantProps } from "class-variance-authority"
import { XIcon } from "lucide-react"

import { cn } from "../../lib/cn"

function Sheet(props: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger(props: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose(props: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetOverlay({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn("fixed inset-s0 z-50 bg-bg/70 backdrop-blur-sm", className)}
      {...props}
    />
  )
}

const sheetContent = cva("fixed z-50 flex flex-col gap-s4 overflow-y-auto border-border bg-surface text-text shadow-lg", {
  variants: {
    side: {
      left: "inset-y-s0 left-s0 h-full w-drawer max-w-full border-r",
      right: "inset-y-s0 right-s0 h-full w-full max-w-sheet border-l",
      bottom: "inset-x-s0 bottom-s0 top-s6 rounded-t-lg border-t",
      // Phones get a bottom sheet, wider screens a right-hand panel.
      auto: "inset-x-s0 bottom-s0 top-s6 rounded-t-lg border-t sm:top-s0 sm:left-auto sm:right-s0 sm:w-full sm:max-w-sheet sm:rounded-none sm:border-t-0 sm:border-l",
    },
  },
  defaultVariants: { side: "right" },
})

function SheetContent({
  className,
  children,
  side,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> &
  VariantProps<typeof sheetContent> & { showCloseButton?: boolean }) {
  return (
    <SheetPrimitive.Portal>
      <SheetOverlay />
      <SheetPrimitive.Content data-slot="sheet-content" className={cn(sheetContent({ side }), className)} {...props}>
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close
            className="absolute top-s3 right-s3 inline-flex size-s6 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
            aria-label="Close"
          >
            <XIcon className="size-s4" aria-hidden />
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sheet-header" className={cn("flex flex-col gap-s1 pl-s4 pt-s4 pr-sheet-close", className)} {...props} />
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sheet-footer" className={cn("mt-auto flex flex-col gap-s2 border-t border-border p-s4", className)} {...props} />
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title data-slot="sheet-title" className={cn("text-lg font-semibold break-words text-text", className)} {...props} />
}

function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description data-slot="sheet-description" className={cn("text-sm text-text-muted", className)} {...props} />
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription }
