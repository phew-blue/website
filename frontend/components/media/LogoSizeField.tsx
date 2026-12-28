import type { LogoSize } from "@/lib/media/types"
import { Choice } from "./controls"
import { Field, messageAt, type Problem } from "./field"

const SIZES: { value: LogoSize; label: string }[] = [
  { value: "s", label: "Small" },
  { value: "m", label: "Medium" },
  { value: "l", label: "Large" },
  { value: "none", label: "None" },
]

interface Props {
  value: LogoSize
  onChange: (value: LogoSize) => void
  problem: Problem | null
}

/** How big the logo is, in every kind of video. */
export const LogoSizeField = ({ value, onChange, problem }: Props) => (
  <Field name="details.logoSize">
    <Choice label="Logo size" value={value} options={SIZES} onChange={onChange} error={messageAt(problem, "details.logoSize")} />
  </Field>
)
