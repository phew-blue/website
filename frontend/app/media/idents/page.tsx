import { IdentForm } from "@/components/media/IdentForm"
import { JobList } from "@/components/media/JobList"
import { MediaShell } from "@/components/media/MediaShell"
import { Navigation } from "@/components/Navigation"
import { pageMeta } from "@/lib/seo"

export const metadata = pageMeta({ title: "Idents — phew.blue", path: "/media/idents/", robots: "noindex" })

export default function IdentsPage() {
  return (
    <>
      <Navigation current="/media" />
      <main id="main-content" className="main">
        <div className="page">
          <MediaShell current="idents">
            <IdentForm />
            <JobList />
          </MediaShell>
        </div>
      </main>
    </>
  )
}
