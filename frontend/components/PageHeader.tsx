import styles from "./PageHeader.module.css"

/** With `heading`, a script can move the focus to the title. */
export function PageHeader({ title, sub, heading }: { title: string; sub?: string; heading?: React.Ref<HTMLHeadingElement> }) {
  return (
    <header className={styles.header}>
      <h1 ref={heading} tabIndex={heading ? -1 : undefined}>{title}</h1>
      {sub && <p className={styles.sub}>{sub}</p>}
    </header>
  )
}
