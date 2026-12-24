import { Navigation } from "@/components/Navigation"
import { posts } from "@/lib/content"
import { longDate } from "@/lib/dates"
import { renderMarkdown } from "@/lib/markdown"
import { pageMeta, postJsonLd } from "@/lib/seo"
import styles from "./page.module.css"

interface Props {
  params: Promise<{ slug: string }>
}

export const dynamicParams = false
export const generateStaticParams = () => posts().map(p => ({ slug: p.id }))

async function load({ params }: Props) {
  const { slug } = await params
  return posts().find(p => p.id === slug)!
}

export async function generateMetadata(props: Props) {
  const { id, data } = await load(props)
  return pageMeta({
    title: `${data.title} — phew.blue`,
    description: data.description,
    path: `/blog/${id}/`,
    type: "article",
  })
}

export default async function PostPage(props: Props) {
  const post = await load(props)
  const { data } = post
  const html = await renderMarkdown(post.body, post.file)

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: postJsonLd(post) }} />
      <Navigation current="/blog" />
      <main id="main-content" className="main">
        <article className="page">
          <a href="/blog" className="back">&larr; Blog</a>
          <header className={styles.header}>
            <h1>{data.title}</h1>
            {data.description && <p className={styles.desc}>{data.description}</p>}
            <p className="muted">
              <time dateTime={data.date}>{longDate(data.date)}</time>
              {" "}
              {data.draft && <span className="pill pill-warn">draft</span>}
            </p>
            <div className="tags">
              {data.tags.map(t => <span key={t} className="tag">{t}</span>)}
            </div>
          </header>

          <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
        </article>
      </main>
    </>
  )
}
