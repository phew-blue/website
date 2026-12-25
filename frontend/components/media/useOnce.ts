import { useRef } from "react"

/** How long presses are ignored after one that worked, in milliseconds. */
const REST = 1000

/**
 * For buttons that change something: runs one thing at a time, and nothing for
 * a moment after one that worked. The second tap of a double tap can come
 * after a quick answer, and would do it again. `act` tells whether it worked.
 */
export function useOnce() {
  const busy = useRef(false)
  return async (act: () => Promise<boolean>) => {
    if (busy.current) return
    busy.current = true
    let worked = false
    try {
      worked = await act()
    } finally {
      if (worked) setTimeout(() => { busy.current = false }, REST)
      else busy.current = false
    }
  }
}
