import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { describe, expect, it, vi } from "vitest"

const asset = (p: string) => join(import.meta.dirname, "../assets", p)

// Written to a folder of its own, so that test images don't end up in the next build.
const root = mkdtempSync(join(tmpdir(), "images-"))
const written = (url: string) => join(root, "public", url)
vi.spyOn(process, "cwd").mockReturnValue(root)
const { responsive } = await import("@/lib/images")

describe("responsive", () => {
  it("writes WebP files, never wider than the source", async () => {
    const image = await responsive(asset("photos/portfolio/BTCC_2018.webp"), [100, 99999])
    const native = image.width
    expect(image.src).toMatch(new RegExp(`^/_img/BTCC_2018-${native}-[0-9a-f]+\\.webp$`))

    const set = image.srcSet.split(", ").map(s => s.split(" "))
    expect(set.map(s => s[1])).toEqual(["100w", `${native}w`])
    for (const [url, w] of [...set, [image.src, `${native}w`]]) {
      const meta = await sharp(written(url)).metadata()
      expect([meta.format, `${meta.width}w`]).toEqual(["webp", w])
    }
  })

  it("copies an SVG unchanged", async () => {
    const icon = await responsive(asset("software/icons/scan.svg"), [48])
    expect(icon.src).toMatch(/^\/_img\/scan-[0-9a-f]+\.svg$/)
    expect(icon.srcSet).toBe("")
    expect(readFileSync(written(icon.src))).toEqual(readFileSync(asset("software/icons/scan.svg")))
  })

  it("fails on a missing image", async () => {
    await expect(responsive(asset("gone.png"), [48])).rejects.toThrow("gone.png")
  })
})
