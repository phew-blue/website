import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

import { bootSequences, portfolio, posts, software } from "@/lib/content"

const ids = (entries: { id: string }[]) => entries.map(e => e.id)

/** A collection folder holding one file. */
function folder(name: string, text: string) {
  const dir = mkdtempSync(join(tmpdir(), "content-"))
  writeFileSync(join(dir, name), text)
  return dir
}

afterEach(() => vi.unstubAllEnvs())

describe("the real content", () => {
  it("loads every file, under today's ids", () => {
    expect(ids(software())).toEqual(["scan", "wallpaper-info", "xeebra-ctrl"])
    expect(ids(posts())).toEqual(["xsquare-suite-v3-5-8-win-11"])
    expect(ids(portfolio())).toEqual([
      "btcc",
      "cloudbass-ob9",
      "glastonbury-2024",
      "head-of-vt",
      "paralympics-cbc-2024",
      "six-day-cycling",
    ])
    expect(ids(bootSequences())).toEqual(["evs", "ip", "ob"])
  })

  it("resolves images to files in assets, both ways they are written", () => {
    const assets = join(process.cwd(), "assets")
    const app = software().find(s => s.id === "xeebra-ctrl")!
    expect(app.data.icon).toBe(join(assets, "software/icons/xeebra-ctrl.svg"))
    expect(app.data.screenshots[0].src).toBe(join(assets, "software/xeebra-ctrl-preview.webp"))
    expect(portfolio()[0].data.photo).toBe(join(assets, "photos/portfolio/BTCC_2018.webp"))
  })

  it("fills in defaults and keeps the text", () => {
    const [scan, wallpaper] = software()
    expect(scan.body).toContain("## What it does")
    expect(scan.body).not.toContain("displayName")
    expect(scan.file).toBe(join(process.cwd(), "content/software/scan.md"))
    expect(wallpaper.data.install).toEqual([])
  })
})

describe("a file with a mistake", () => {
  it("names the file and the missing field", () => {
    const dir = folder("broken.md", '---\nrepo: "a/b"\n---\nText')
    expect(() => software(dir)).toThrow(/broken\.md[^]*displayName/)
  })

  it("names an unknown key", () => {
    const dir = folder("typo.md", '---\nrepo: "a/b"\ndisplayName: "x"\nsumary: "y"\n---\n')
    expect(() => software(dir)).toThrow(/typo\.md[^]*sumary/)
  })

  it("names an unknown key inside a boot sequence line", () => {
    const dir = folder("odd.yaml", 'name: "x"\nlines:\n  - type: ok\n    lable: "y"\n')
    expect(() => bootSequences(dir)).toThrow(/odd\.yaml[^]*lable/)
  })

  it.each([
    ["a missing image", "@assets/gone.svg", "no such image"],
    ["an empty image", "", "no path"],
    ["a folder as an image", "@assets/photos", "no such image"],
    ["another kind of file as an image", "@assets/fonts/Geist-LICENSE.txt", "not an image type"],
    ["an image outside content and assets", "@assets/../public/favicon.svg", "no such image"],
    ["an image beside the file, outside content", "./outside.svg", "no such image"],
  ])("names %s", (_, icon, message) => {
    const dir = folder("badimage.md", `---\nrepo: "a/b"\ndisplayName: "x"\nicon: "${icon}"\n---\n`)
    writeFileSync(join(dir, "outside.svg"), "<svg/>")
    let error = ""
    try { software(dir) } catch (err) { error = String(err) }
    expect(error).toMatch(/badimage\.md: [^]*at icon/)
    expect(error).toContain(message)
    expect(error).toContain(icon)
    expect(error).not.toContain(process.cwd())
  })

  it("reports a YAML mistake every time, not just the first", () => {
    const dir = folder("yaml.md", '---\nrepo: "a/b\n---\n')
    const load = () => {
      try { software(dir) } catch (err) { return String(err) }
    }
    const first = load()
    expect(first).toMatch(/yaml\.md: [^]*unexpected end of the stream/)
    expect(load()).toBe(first)
  })

  it("names a file in a subfolder rather than skip it", () => {
    const dir = folder("fine.md", '---\nrepo: "a/b"\ndisplayName: "x"\n---\n')
    mkdirSync(join(dir, "2026"))
    writeFileSync(join(dir, "2026/lost.md"), "")
    expect(() => software(dir)).toThrow(/2026\/lost\.md[^]*subfolder/)
  })
})

describe("a draft post", () => {
  const dir = folder("draft.md", '---\ntitle: "x"\ndate: "2026-01-01"\ndraft: true\n---\n')

  it("is left out of a production build", () => {
    vi.stubEnv("NODE_ENV", "production")
    expect(posts(dir)).toEqual([])
  })

  it("shows in development", () => {
    vi.stubEnv("NODE_ENV", "development")
    expect(ids(posts(dir))).toEqual(["draft"])
  })
})
