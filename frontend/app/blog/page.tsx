import { EntryCard } from "@/components/EntryCard"
import { Navigation } from "@/components/Navigation"
import { PageHeader } from "@/components/PageHeader"
import { posts } from "@/lib/content"
import { longDate, shortDate } from "@/lib/dates"
import { pageMeta } from "@/lib/seo"
import styles from "./page.module.css"

const description = "Field notes from the homelab and broadcast kit — mostly the things that went wrong."

export const metadata = pageMeta({ title: "Blog — phew.blue", description, path: "/blog/" })

export default function BlogPage() {
  const [latest, ...rest] = posts().sort((a, b) => +new Date(b.data.date) - +new Date(a.data.date))

  return (
    <>
      <Navigation current="/blog" />
      <main id="main-content" className="main">
        <div className="page">
          <PageHeader title="Notes" sub={description} />

          {latest && (
            <a href={`/blog/${latest.id}`} className={`panel ${styles.featured}`}>
              <p className="muted">Latest</p>
              <h2>{latest.data.title}</h2>
              {latest.data.description && <p className={styles.desc}>{latest.data.description}</p>}
              <div className="tags">
                {latest.data.tags.map(t => <span key={t} className="tag">{t}</span>)}
              </div>
              <p className="muted">{longDate(latest.data.date)} {latest.data.draft && <span className="pill pill-warn">draft</span>}</p>
            </a>
          )}

          {rest.length > 0 && (
            <section className={`section ${styles.rest}`}>
              <h2>Also</h2>
              <div className={styles.grid}>
                {rest.map(post => (
                  <EntryCard
                    key={post.id}
                    href={`/blog/${post.id}`}
                    title={post.data.title}
                    description={post.data.description}
                    tags={post.data.tags}
                    badge={post.data.draft ? "draft" : undefined}
                    meta={shortDate(post.data.date)}
                  />
                ))}
              </div>
            </section>
          )}

          {!latest && <p className="muted">Nothing here yet.</p>}
        </div>
      </main>
    </>
  )
}
