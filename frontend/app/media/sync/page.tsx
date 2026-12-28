import { MediaShell } from "@/components/media/MediaShell"
import { SyncChecks } from "@/components/media/SyncChecks"
import { Navigation } from "@/components/Navigation"
import { pageMeta } from "@/lib/seo"

export const metadata = pageMeta({ title: "Sync checks — phew.blue", path: "/media/sync/", robots: "noindex" })

export default function SyncPage() {
  return (
    <>
      <Navigation current="/media" />
      <main id="main-content" className="main">
        <div className="page">
          <MediaShell current="sync"><SyncChecks /></MediaShell>
        </div>
      </main>
    </>
  )
}
