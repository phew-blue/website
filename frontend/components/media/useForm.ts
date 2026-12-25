import { useState } from "react"

import { restore, type Forms } from "@/lib/media/details"
import { load, save } from "@/lib/media/stored"
import type { Kind } from "@/lib/media/types"
import { useMedia } from "./MediaShell"

const isObject = (v: unknown): v is object => typeof v === "object" && v !== null

/** What a form holds, remembered on the device but for the fields in `forgets`. */
export function useForm<K extends Kind>(kind: K, forgets: readonly (keyof Forms[K])[] = []) {
  const { options } = useMedia()
  const key = `media.${kind}`
  const without = (what: object) => Object.fromEntries(Object.entries(what).filter(([field]) => !forgets.includes(field as keyof Forms[K])))
  // An older page may have remembered more.
  const [form, setForm] = useState(() => restore(kind, without(load(key, isObject) ?? {}), options))

  const change = (what: Partial<Forms[K]>) => {
    const next = { ...form, ...what }
    setForm(next)
    save(key, without(next))
  }
  return [form, change] as const
}
