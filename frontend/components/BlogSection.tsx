import { posts } from "@/lib/content"
import { shortDate } from "@/lib/dates"

export function BlogSection() {
  const latest = posts()
    .filter(p => !p.data.draft)
    .sort((a, b) => +new Date(b.data.date) - +new Date(a.data.date))
    .slice(0, 5)

  return (
    <section id="blog" className="section">
      <div className="section-head">
        <h2>Latest</h2>
        <a href="/blog" aria-label="View all blog posts">View all</a>
      </div>
      <div className="panel">
        {latest.map(post => (
          <a key={post.id} href={`/blog/${post.id}`} className="row">
            <span>
              <span className="row-title">{post.data.title}</span>
              <span className="muted">{shortDate(post.data.date)}</span>
            </span>
          </a>
        ))}
        {latest.length === 0 && <p className="row muted">Nothing yet.</p>}
      </div>
    </section>
  )
}
