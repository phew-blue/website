import styles from "./PageHeader.module.css"

export function PageHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <header className={styles.header}>
      <h1>{title}</h1>
      {sub && <p className={styles.sub}>{sub}</p>}
    </header>
  )
}
