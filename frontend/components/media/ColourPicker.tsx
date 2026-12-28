import { useId } from "react"

import type { Options } from "@/lib/media/types"
import styles from "./ColourPicker.module.css"

interface Props {
  /** #rrggbb */
  value: string
  colours: Options["colours"]
  onPick: (hex: string) => void
}

/** Every colour to tap. The one in use can be picked too, so that it stays when the rest changes. */
export function ColourPicker({ value, colours, onPick }: Props) {
  const label = useId()
  return (
    <div role="group" aria-labelledby={label} className="flex flex-col gap-s1">
      <p><span id={label}>Colour</span> <span className="text-text-muted">{colours.find(c => c.hex === value)?.id}</span></p>
      <div className={styles.swatches}>
        {colours.map(({ id, hex }) => (
          <button
            key={id}
            type="button"
            className={styles.swatch}
            style={{ backgroundColor: hex }}
            aria-label={id}
            aria-pressed={hex === value}
            onClick={() => onPick(hex)}
          />
        ))}
      </div>
      <p className="text-sm text-text-muted">Follows the name until you pick one</p>
    </div>
  )
}
