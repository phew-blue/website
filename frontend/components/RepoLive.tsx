"use client"

import { useEffect, useState } from "react"

import { longDate, shortDate } from "@/lib/dates"
import { liveRepoData, type ChangelogEntry, type Release, type RepoData } from "@/lib/github"
import styles from "./RepoLive.module.css"

/*
 * The parts of the software pages that show release data. They are rendered at
 * build time with what GitHub said then, and refreshed in the browser, so a
 * new release of one of these projects appears without rebuilding the site.
 *
 * The build's version is the fallback: with JavaScript off, or GitHub out of
 * reach, the page shows that.
 */

/**
 * The repo's data, first as built, then with the releases as they are now.
 * Every use asks for them again, so call it once per repo on a page.
 */
export function useRepo(initial: RepoData): RepoData {
  const [live, setLive] = useState<RepoData>()

  useEffect(() => {
    let wanted = true
    liveRepoData(initial.repo).then(data => {
      if (wanted) setLive(data)
    })
    return () => { wanted = false }
  }, [initial.repo])

  // An unreachable GitHub looks the same as a repo with no releases. Either
  // way there is nothing to say that the build didn't already. And until a new
  // repo's answer is in, `live` is still the previous one's.
  if (live?.repo !== initial.repo || !live.releases.length) return initial
  return { ...initial, release: live.release, releases: live.releases }
}

/** A card's version and month. */
export function CardRelease({ initial, dateClassName = "" }: { initial: RepoData; dateClassName?: string }) {
  const { release } = useRepo(initial)
  return (
    <>
      <span className="pill" data-gh="tag" hidden={!release}>{release?.tag}</span>
      <span className={`muted ${dateClassName}`} data-gh="date-short" hidden={!release}>
        {release && shortDate(release.publishedAt)}
      </span>
    </>
  )
}

interface OfferProps {
  initial: RepoData
  /** Part of the name of the release file to offer as a download. */
  asset?: string
  /** The command to show when the release has no such file. */
  install?: string
  children: React.ReactNode
}

/** The file to offer, and the button's small print. */
function findDownload(release: Release | null, asset?: string) {
  const file = asset ? release?.assets.find(a => a.name.includes(asset)) : undefined
  return file && { url: file.downloadUrl, meta: `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB` }
}

/** The inside of the featured project's card: `children` beside its release, and what changed below. */
export function FeaturedRelease({ initial, asset, install, children }: OfferProps) {
  const { release } = useRepo(initial)
  const download = findDownload(release, asset)
  return (
    <>
      <div className={styles.featuredTop}>
        {children}
        <div className={styles.featuredRelease}>
          <div className={styles.version} data-gh="tag" hidden={!release}>{release?.tag}</div>
          <div className="muted" data-gh="date-long" hidden={!release}>{release && longDate(release.publishedAt)}</div>
          {/* Not a link: the whole card is one, to the project's page. */}
          <span className="btn" data-gh="download" hidden={!download}>
            Download<small data-gh="download-meta">{download?.meta}</small>
          </span>
          {install && <code className="cmd" data-gh="install" hidden={!!download}>{install}</code>}
        </div>
      </div>
      <div className={styles.changelog} data-gh="changelog" hidden={!release?.changelog.length}>
        <p className="row-title" data-gh="cl-title">Changes in {release?.tag}</p>
        {release && <Changes entries={release.changelog} />}
      </div>
    </>
  )
}

/** A project's page below its title: the current release, then `children`, then the latest releases. */
export function RepoDetails({ initial, asset, install, children }: OfferProps) {
  const { repo, license, release, releases } = useRepo(initial)
  const download = findDownload(release, asset)
  return (
    <>
      <div className={`panel ${styles.band}`}>
        <div data-gh="tag-group" hidden={!release}>
          <div className={styles.version} data-gh="tag">{release?.tag}</div>
          <div className="muted" data-gh="date-long">{release && longDate(release.publishedAt)}</div>
        </div>
        <div className="muted" data-gh="none" hidden={!!release}>No tagged release yet</div>

        <a className="btn" data-gh="download" href={download?.url} hidden={!download}>
          Download
          <small data-gh="download-meta">{download?.meta}</small>
        </a>
        {install && <code className="cmd" data-gh="install" hidden={!!download}>{install}</code>}

        {/* scripts/site-snapshot.mjs finds the licence by this class. */}
        <div className={styles["band-meta"]}>
          {license && <span className="muted">{license}</span>}
          <a href={`https://github.com/${repo}`} target="_blank" rel="noopener">GitHub ↗</a>
        </div>
      </div>

      {children}

      <section className={`section ${styles.releases}`} data-gh="releases" hidden={releases.length === 0}>
        <div className="section-head">
          <h2>Releases</h2>
          <a href={`https://github.com/${repo}/releases`} target="_blank" rel="noopener">All releases on GitHub ↗</a>
        </div>
        <div className="panel">
          {releases.map((rel, i) => (
            // Only the newest release is shown at full strength.
            <div key={rel.tag} className={i > 0 ? `${styles.release} ${styles.old}` : styles.release} data-gh="rel-slot">
              <div className={styles.releaseHead}>
                <span className={styles.releaseTag} data-gh="rel-tag">{rel.tag}</span>
                <span className="muted" data-gh="rel-date">{longDate(rel.publishedAt)}</span>
                <span className="pill pill-warn" data-gh="rel-pre" hidden={!rel.prerelease}>pre-release</span>
              </div>
              <div data-gh="cl-list" hidden={!rel.changelog.length}>
                <Changes entries={rel.changelog} />
              </div>
              <p className="muted" data-gh="cl-none" hidden={!!rel.changelog.length}>No release notes published</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}

function Changes({ entries }: { entries: ChangelogEntry[] }) {
  return entries.map((entry, i) => (
    <div key={i} className="change" data-gh="cl-slot">
      <span className={`change-type cl-type--${entry.type}`} data-gh="cl-type">{entry.type}</span>
      <span data-gh="cl-text">{entry.text}</span>
    </div>
  ))
}
