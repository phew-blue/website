import { Navigation } from "@/components/Navigation"
import { pageMeta } from "@/lib/seo"
import styles from "./not-found.module.css"

export const metadata = pageMeta({ title: "404 — phew.blue", path: "/404/" })

export default function NotFound() {
  return (
    <>
      <Navigation />
      <main id="main-content" className={`main ${styles.lost}`}>
        <div className="page">
          <p className="muted">404</p>
          <h1>Page not found</h1>
          <p className={styles.home}><a href="/">&larr; Back home</a></p>
        </div>
      </main>
    </>
  )
}
