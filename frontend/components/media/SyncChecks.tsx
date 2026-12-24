"use client"

import { useEffect, useId, useState } from "react"

import { EmptyState } from "@/brand/kit/EmptyState"
import { List, ListRow } from "@/brand/kit/ListRow"
import { api } from "@/lib/media/api"
import type { Library } from "@/lib/media/types"
import { bytes } from "@/lib/media/when"
import { Action } from "./controls"
import { Loading, useMedia } from "./MediaShell"
import styles from "./SyncChecks.module.css"

/** Take this out once they have been. */
const UNTRIED = "These files haven't been tried on a real EVS or HyperDeck yet."

/** Ready-made files that show whether sound and picture are in time. */
export function SyncChecks() {
  const { connection, report } = useMedia()
  const [library, setLibrary] = useState<Library>()
  const [failed, setFailed] = useState(false)
  const loaded = library !== undefined

  useEffect(() => {
    if (loaded) return
    let wanted = true
    setFailed(false)
    api.library().then(
      got => { if (wanted) setLibrary(got) },
      (e: unknown) => {
        if (!wanted) return
        setFailed(true)
        report(e)
      },
    )
    return () => { wanted = false }
  }, [loaded, connection, report])

  if (!library) return failed ? null : <Loading />
  if (!library.groups.length) return <EmptyState title="There are no sync checks yet." />
  return (
    <div className={styles.groups}>
      <p className="muted">{UNTRIED}</p>
      {library.groups.map(group => <Group key={group.id} {...group} />)}
    </div>
  )
}

function Group({ title, preview, files }: Library["groups"][number]) {
  const heading = useId()
  return (
    <section className="section" aria-labelledby={heading}>
      <h2 id={heading}>{title}</h2>
      <div className={styles.group}>
        <video className={styles.video} src={preview} aria-label={title} controls playsInline preload="metadata" />
        <List>
          {files.map(({ machine, format, name, bytes: size, url }) => (
            <ListRow
              key={name}
              title={<span className={styles.file}>{machine} · {format} · <span className={styles.size}>{bytes(size)}</span></span>}
              actions={<Action asChild><a href={url} aria-label={`Download ${machine}, ${format}`}>Download</a></Action>}
            />
          ))}
        </List>
      </div>
    </section>
  )
}
