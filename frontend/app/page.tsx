import { BlogSection } from "@/components/BlogSection"
import { ContactSection } from "@/components/ContactSection"
import { Navigation } from "@/components/Navigation"
import { SoftwareSection } from "@/components/SoftwareSection"
import { pageMeta } from "@/lib/seo"
import styles from "./page.module.css"

export const metadata = pageMeta({ path: "/" })

// The first-visit start-up check (components/BootSequence.tsx) is switched
// off for now. To show it, add
// `import { BootSequence } from "@/components/BootSequence"` and put
// <BootSequence /> before <Navigation />.
const freelance = process.env.PHEW_BLUE_FREELANCE === "true"

export default function Home() {
  return (
    <>
      <Navigation />
      <main id="main-content" className={`main page ${styles.home}`}>
        {/* The hero h1 only renders in freelance mode; this keeps a page h1 for
            screen readers and crawlers without changing the visual design. */}
        {!freelance && <h1 className="sr-only">Robert Sumner — Broadcast Technology & Software</h1>}
        {freelance && (
          <section id="hero">
            <p className="muted">VT · Edit Guarantee · Broadcast Technology</p>
            <h1>Robert Sumner</h1>
            <p className={styles.heroDesc}>10+ years across live Outside Broadcast productions and post-production workflows. EVS, IP, UHD. Based in the UK.</p>
          </section>
        )}
        <SoftwareSection />
        <BlogSection />
        <ContactSection />
      </main>
    </>
  )
}
