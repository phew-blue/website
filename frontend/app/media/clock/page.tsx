import { ClockForm } from "@/components/media/ClockForm"
import { JobList } from "@/components/media/JobList"
import { MediaShell } from "@/components/media/MediaShell"
import { Navigation } from "@/components/Navigation"
import { pageMeta } from "@/lib/seo"

export const metadata = pageMeta({ title: "Clock — phew.blue", path: "/media/clock/", robots: "noindex" })

export default function ClockPage() {
  return (
    <>
      <Navigation current="/media" />
      <main id="main-content" className="main">
        <div className="page">
          <MediaShell current="clock">
            <ClockForm />
            <JobList />
          </MediaShell>
        </div>
      </main>
    </>
  )
}
