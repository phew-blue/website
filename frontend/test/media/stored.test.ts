import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { defaults, restore } from "@/lib/media/details"
import { forget, load, save } from "@/lib/media/stored"
import { options } from "./options"

const isText = (v: unknown): v is string => typeof v === "string"
const isObject = (v: unknown): v is object => typeof v === "object" && v !== null

let kept: Map<string, string>
beforeEach(() => {
  kept = new Map()
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

describe("stored", () => {
  it("keeps a value until it is forgotten", () => {
    save("k", { a: 1 })
    expect(load("k", isObject)).toEqual({ a: 1 })
    forget("k")
    expect(load("k", isObject)).toBeNull()
  })

  it("gives null for nothing, for broken JSON and for the wrong shape", () => {
    expect(load("k", isText)).toBeNull()
    kept.set("k", "{")
    expect(load("k", isObject)).toBeNull()
    save("k", 5)
    expect(load("k", isText)).toBeNull()
  })

  it("carries on without storage", () => {
    const refuse = () => { throw new DOMException("no", "SecurityError") }
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, removeItem: refuse })
    expect(load("k", isText)).toBeNull()
    expect(() => save("k", 1)).not.toThrow()
    expect(() => forget("k")).not.toThrow()
    vi.stubGlobal("localStorage", undefined)
    expect(load("k", isText)).toBeNull()
    expect(() => save("k", 1)).not.toThrow()
  })

  it("doesn't throw on a value that isn't JSON", () => {
    const loop: { self?: unknown } = {}
    loop.self = loop
    expect(() => save("k", loop)).not.toThrow()
  })
})

describe("restore", () => {
  const remembered = (kind: "ident" | "clock" | "countdown", saved: unknown) => {
    save("k", saved)
    return restore(kind, load("k", isObject), options)
  }

  it("brings back what was chosen", () => {
    const ident = { ...defaults("ident"), tracks: 12, colour: "#0092ca", logoSize: "none", logoPos: "left" }
    expect(remembered("ident", ident)).toEqual(ident)
    const clock = { ...defaults("clock"), seconds: "45", bars: true, logoPos: "above" }
    expect(remembered("clock", clock)).toEqual(clock)
    const countdown = { ...defaults("countdown"), mode: "time", until: "19:30", look: "bar" }
    expect(remembered("countdown", countdown)).toEqual(countdown)
  })

  it("uses the default for a choice that is no longer offered", () => {
    expect(remembered("countdown", { look: "gone", seconds: 60 })).toEqual({ ...defaults("countdown"), seconds: 60 })
    expect(remembered("ident", { colour: "#123456", tracks: 4 })).toEqual({ ...defaults("ident"), tracks: 4 })
    expect(remembered("ident", { tracks: 99, logoPos: "above", logoSize: "xl" })).toEqual(defaults("ident"))
  })

  it("uses the defaults for nothing, and ignores what it doesn't know", () => {
    expect(restore("clock", null, options)).toEqual(defaults("clock"))
    expect(remembered("clock", { bars: "yes", flash: null, other: 1 })).toEqual(defaults("clock"))
  })
})
