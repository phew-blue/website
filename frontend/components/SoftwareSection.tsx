import { software } from "@/lib/content"
import { buildRepoData } from "@/lib/github-build"
import { responsive } from "@/lib/images"
import { CardRelease } from "./RepoLive"
import styles from "./SoftwareSection.module.css"

export async function SoftwareSection() {
  const cards = await Promise.all(software().map(async ({ id, data }) => ({
    id,
    data,
    repo: await buildRepoData(data.repo),
    icon: data.icon && await responsive(data.icon, []),
    shot: data.screenshots[0] && await responsive(data.screenshots[0].src, [480, 800, 1200]),
  })))

  return (
    <section id="software" className="section">
      <div className="section-head">
        <h2>Open Source</h2>
        <a href="/software">View details</a>
      </div>
      <div className={styles.cards}>
        {cards.map(({ id, data, repo, icon, shot }) => (
          <a key={id} href={`/software/${id}`} className={`panel ${styles.card}`} data-gh-repo={data.repo}>
            {/* Decorative here: the card names the app, and its own page describes the shot. */}
            {shot && (
              <img
                {...shot}
                alt=""
                className={styles.shot}
                sizes="(max-width: 640px) 100vw, (max-width: 960px) 50vw, 380px"
                loading="lazy"
                decoding="async"
              />
            )}
            <span className={styles.body}>
              {icon && <img src={icon.src} alt="" className="app-icon" width="48" height="48" />}
              <span>
                <span className="row-title">{data.displayName}</span>
                <span className="muted">{data.summary ?? repo.description ?? ""}</span>
              </span>
            </span>
            <span className={styles.foot}>
              <CardRelease initial={repo} />
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}
