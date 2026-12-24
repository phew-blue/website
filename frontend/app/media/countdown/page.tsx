import { CountdownForm } from "@/components/media/CountdownForm"
import { JobList } from "@/components/media/JobList"
import { MediaShell } from "@/components/media/MediaShell"
import { Navigation } from "@/components/Navigation"
import { pageMeta } from "@/lib/seo"

export const metadata = pageMeta({ title: "Countdown — phew.blue", path: "/media/countdown/", robots: "noindex" })

export default function CountdownPage() {
  return (
    <>
      <Navigation current="/media" />
      <main id="main-content" className="main">
        <div className="page">
          <MediaShell current="countdown">
            <CountdownForm />
            <JobList />
          </MediaShell>
        </div>
      </main>
    </>
  )
}
