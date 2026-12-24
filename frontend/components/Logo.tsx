import { readFileSync } from "node:fs"
import path from "node:path"

import styles from "./Logo.module.css"

const logo = readFileSync(path.join(process.cwd(), "assets/logo.svg"), "utf8")

/** The Phew Blue logo, inline so the wordmark takes the page's text colour in light and dark. */
export function Logo() {
  return <span className={styles.logo} role="img" aria-label="phew.blue" dangerouslySetInnerHTML={{ __html: logo }} />
}
