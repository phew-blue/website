import { Button, type ButtonProps } from "@/brand/kit/Button"
import { Segmented, type SegmentedOption } from "@/brand/kit/Segmented"
import { Select } from "@/brand/kit/Select"
import { cn } from "@/brand/lib/cn"

/*
 * The kit's small controls, with a label everyone can see and at least 44 px
 * (min-h-tap) to tap.
 */

interface Props<V extends string> {
  label: string
  value: V
  options: SegmentedOption<V>[]
  onChange: (value: V) => void
  disabled?: boolean
}

/** One of a few short options, all in sight. */
export function Choice<V extends string>({ label, ...props }: Props<V>) {
  return (
    <div className="flex flex-col items-start gap-s1">
      {/* The kit gives the group the same name. */}
      <span aria-hidden>{label}</span>
      <Segmented label={label} className="*:min-h-tap" {...props} />
    </div>
  )
}

/** One of many options, or of long ones. */
export function Pick<V extends string>({ label, ...props }: Props<V>) {
  return (
    <label className="flex flex-col gap-s1">
      <span>{label}</span>
      <Select label={label} className="[&>select]:min-h-tap" {...props} />
    </label>
  )
}

export const Action = ({ className, ...props }: ButtonProps) => <Button className={cn("min-h-tap", className)} {...props} />
