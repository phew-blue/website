import { EntryCard } from "@/components/EntryCard"
import { Navigation } from "@/components/Navigation"
import { PageHeader } from "@/components/PageHeader"
import { FeaturedRelease } from "@/components/RepoLive"
import { software } from "@/lib/content"
import { buildRepoData } from "@/lib/github-build"
import { responsive } from "@/lib/images"
import { pageMeta } from "@/lib/seo"
import styles from "./page.module.css"

export const metadata = pageMeta({
  title: "Software — phew.blue",
  description: "Open-source tools built for broadcast production and homelab infrastructure.",
  path: "/software/",
})

export default async function SoftwarePage() {
  const entries = await Promise.all(software().map(async ({ id, data }) => ({
    id,
    data,
    repo: await buildRepoData(data.repo),
    icon: data.icon && (await responsive(data.icon, [])).src,
  })))
  const featured = entries.find(e => e.data.featured)
  const secondary = entries.filter(e => !e.data.featured)

  return (
    <>
      <Navigation current="/software" />
      <main id="main-content" className="main">
        <div className="page">
          <PageHeader
            title="Open Source Projects"
            sub="Tools built for broadcast production and homelab infrastructure."
          />

          {featured && (
            <a
              href={`/software/${featured.id}`}
              className={`panel ${styles.featured}`}
              data-gh-repo={featured.data.repo}
              data-gh-asset={featured.data.downloadAsset}
            >
              {/* What it offers: a release asset to download, or an install command
                  from front matter. Never assume a container image exists — not
                  every project here publishes one. */}
              <FeaturedRelease
                initial={featured.repo}
                asset={featured.data.downloadAsset}
                install={featured.data.install[0]?.command}
              >
                {featured.icon && <img src={featured.icon} alt="" className="app-icon" width="48" height="48" />}
                <div className={styles.info}>
                  <p className="muted">Featured</p>
                  <h2>{featured.data.displayName}</h2>
                  <p className={styles.desc}>{featured.data.summary ?? featured.repo.description}</p>
                  <div className="tags">
                    {featured.data.tags.map(t => <span key={t} className="tag">{t}</span>)}
                  </div>
                </div>
              </FeaturedRelease>
            </a>
          )}

          {secondary.length > 0 && (
            <section className={`section ${styles.rest}`}>
              <h2>Also</h2>
              <div className={styles.grid}>
                {secondary.map(({ id, data, repo, icon }) => (
                  <EntryCard
                    key={id}
                    href={`/software/${id}`}
                    title={data.displayName}
                    description={data.summary ?? repo.description ?? undefined}
                    tags={data.tags}
                    icon={icon}
                    repo={repo}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </>
  )
}
