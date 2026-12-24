import { personalInfo } from "@/lib/personal"
import styles from "./ContactSection.module.css"

export function ContactSection() {
  return (
    <section id="contact" className="section">
      <h2>Get in Touch</h2>
      <div className={`panel ${styles.contact}`}>
        <a href={`mailto:${personalInfo.email}`} className="row">
          <span className={styles.icon}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="2" y="4" width="20" height="16" rx="2" />
              <path d="m2 7 10 6 10-6" />
            </svg>
          </span>
          <span>
            <span className="row-title">Email</span>
            <span className="muted">{personalInfo.email}</span>
          </span>
        </a>
        <a href={personalInfo.linkedin} className="row" target="_blank" rel="noopener">
          <span className={styles.icon} aria-hidden="true">in</span>
          <span>
            <span className="row-title">LinkedIn</span>
            <span className="muted">{personalInfo.name}</span>
          </span>
        </a>
      </div>
    </section>
  )
}
