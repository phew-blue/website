import type { RepoData } from "@/lib/github"
import styles from "./EntryCard.module.css"
import { CardRelease } from "./RepoLive"

interface Props {
  href: string
  title: string
  description?: string
  tags?: string[]
  /** Short monospace badge, such as "draft". */
  badge?: string
  /** Quiet text beside the badge, usually a date. */
  meta?: string
  /** The app's icon (its URL); omit for none. */
  icon?: string
  /** The app's release data: its version and month take the place of `badge` and `meta`. */
  repo?: RepoData
}

/**
 * A listing card. The whole card is the link — no inner anchors, so there is
 * no small target to aim for and no dead area inside a clickable box.
 *
 * Shared by /software and /blog so the two listing pages have the same layout
 * rather than two implementations that drift apart.
 */
export function EntryCard({ href, title, description, tags = [], badge, meta, icon, repo }: Props) {
  return (
    <a href={href} className={`panel ${styles.card}`} data-gh-repo={repo?.repo}>
      <span className={styles.body}>
        {icon && <img src={icon} alt="" className="app-icon" width="48" height="48" />}
        <span>
          <span className="row-title">{title}</span>
          {description && <span className="muted">{description}</span>}
        </span>
      </span>
      {tags.length > 0 && (
        <span className="tags">
          {tags.map(t => <span key={t} className="tag">{t}</span>)}
        </span>
      )}
      <span className={styles.foot}>
        {repo ? <CardRelease initial={repo} dateClassName={styles.meta} /> : (
          <>
            {badge && <span className="pill">{badge}</span>}
            {meta && <span className={`muted ${styles.meta}`}>{meta}</span>}
          </>
        )}
      </span>
    </a>
  )
}
