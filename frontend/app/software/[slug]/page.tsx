import { Navigation } from "@/components/Navigation"
import { RepoDetails } from "@/components/RepoLive"
import { software } from "@/lib/content"
import { buildRepoData } from "@/lib/github-build"
import { responsive } from "@/lib/images"
import { renderMarkdown } from "@/lib/markdown"
import { pageMeta } from "@/lib/seo"
import styles from "./page.module.css"

interface Props {
  params: Promise<{ slug: string }>
}

export const dynamicParams = false
export const generateStaticParams = () => software().map(e => ({ slug: e.id }))

async function load({ params }: Props) {
  const { slug } = await params
  const entry = software().find(e => e.id === slug)!
  const repo = await buildRepoData(entry.data.repo)
  return { entry, repo, description: entry.data.summary ?? repo.description ?? undefined }
}

export async function generateMetadata(props: Props) {
  const { entry, description } = await load(props)
  return pageMeta({ title: `${entry.data.displayName} — phew.blue`, description, path: `/software/${entry.id}/` })
}

// Screenshots fill .page (72rem), one column when there's a single shot
// and two or more once the auto-fit grid has room. Without a sizes attribute the
// browser assumes 100vw; too small a srcset leaves it upscaling.
const shotSizes = (count: number) =>
  count === 1
    ? "(max-width: 1200px) calc(100vw - 2rem), 1152px"
    : "(max-width: 700px) calc(100vw - 2rem), (max-width: 1200px) calc((100vw - 4rem) / 2), 568px"

export default async function SoftwareEntryPage(props: Props) {
  const { entry: { data, body, file }, repo, description } = await load(props)
  const icon = data.icon && await responsive(data.icon, [])
  const html = await renderMarkdown(body, file)
  const shots = await Promise.all(data.screenshots.map(async shot => ({
    alt: shot.alt,
    // Infinity: the file at its own full size too.
    image: await responsive(shot.src, [480, 960, 1440, 1920, Infinity]),
  })))

  return (
    <>
      <Navigation current="/software" />
      <main id="main-content" className="main">
        <article className="page" data-gh-repo={data.repo} data-gh-asset={data.downloadAsset}>
          <a href="/software" className="back">&larr; Software</a>

          <header className={styles.header}>
            <div className={styles.name}>
              {icon && <img src={icon.src} alt="" className="app-icon" width="56" height="56" />}
              <h1>{data.displayName}</h1>
            </div>
            {description && <p className={styles.desc}>{description}</p>}
            <div className="tags">
              {data.tags.map(t => <span key={t} className="tag">{t}</span>)}
            </div>
          </header>

          <RepoDetails initial={repo} asset={data.downloadAsset} install={data.install[0]?.command}>
            <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />

            {shots.length > 0 && (
              <section className={styles.shots}>
                {shots.map(({ image, alt }) => (
                  <figure key={image.src} className={styles.shot}>
                    <img {...image} alt={alt} sizes={shotSizes(shots.length)} loading="lazy" decoding="async" />
                    <figcaption className="muted">{alt}</figcaption>
                  </figure>
                ))}
              </section>
            )}

            {data.install.length > 0 && (
              <section className={`section ${styles.install}`}>
                <h2>Install</h2>
                <div className="panel">
                  {data.install.map(step => (
                    <div key={step.label} className={`row ${styles.step}`}>
                      <span className="row-title">{step.label}</span>
                      <code className="cmd">{step.command}</code>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </RepoDetails>
        </article>
      </main>
    </>
  )
}
