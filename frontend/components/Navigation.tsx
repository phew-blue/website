import { Logo } from "./Logo"
import { MediaLink } from "./MediaLink"
import styles from "./Navigation.module.css"

const links = [
  { href: "/software", label: "Software" },
  { href: "/blog", label: "Blog" },
] as const

/** `current` is the section the page belongs to; leave it out on the others. */
export function Navigation({ current }: { current?: (typeof links)[number]["href"] | "/media" }) {
  return (
    <header className={styles.bar}>
      <nav className={`page ${styles.nav}`}>
        <a href="/"><Logo /></a>
        <div className={styles.links}>
          {links.map(l => (
            <a key={l.href} href={l.href} className={styles.link} aria-current={l.href === current ? "page" : undefined}>
              {l.label}
            </a>
          ))}
          {current === "/media"
            ? <a href="/media/idents/" className={`${styles.link} ${styles.media}`} aria-current="page">Media</a>
            : <MediaLink />}
          <a href="/#contact" className={styles.link}>Contact</a>
        </div>
      </nav>
    </header>
  )
}
