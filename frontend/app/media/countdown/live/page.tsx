import type { Viewport } from "next"

import { LiveCountdown } from "@/components/media/LiveCountdown"
import { pageMeta } from "@/lib/seo"

export const metadata = pageMeta({ title: "Live countdown — phew.blue", path: "/media/countdown/live/", robots: "noindex" })

/** Up to the edges of the screen, with nothing of the browser standing out against the black. */
export const viewport: Viewport = { viewportFit: "cover", themeColor: "black" }

export default function LiveCountdownPage() {
  return <LiveCountdown />
}
