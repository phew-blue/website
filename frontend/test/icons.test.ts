import fs from "node:fs"
import path from "node:path"
import sharp from "sharp"
import { describe, expect, it } from "vitest"

const file = (address: string) => path.join(import.meta.dirname, "../public", address)
const manifest = JSON.parse(fs.readFileSync(file("site.webmanifest"), "utf8")) as {
  icons: { src: string; sizes: string; type: string; purpose: string }[]
}

describe("the icons", () => {
  it("are named in every page's head", () => {
    const page = fs.readFileSync(path.join(import.meta.dirname, "../out/index.html"), "utf8")
    for (const link of ['rel="icon" href="/favicon.svg"', 'rel="apple-touch-icon" href="/apple-touch-icon.png"', 'rel="manifest" href="/site.webmanifest"']) {
      expect(page).toContain(`<link ${link}`)
    }
  })

  it("are a phone's home screen size, with no see-through corners to turn black", async () => {
    const { width, height } = await sharp(file("apple-touch-icon.png")).metadata()
    expect([width, height]).toEqual([180, 180])
    expect((await sharp(file("apple-touch-icon.png")).stats()).isOpaque).toBe(true)
  })

  it.each(manifest.icons)("are in the manifest as they are: $src", async ({ src, sizes, type }) => {
    const { width, height, format } = await sharp(file(src)).metadata()
    expect([`${width}x${height}`, `image/${format}`]).toEqual([sizes, type])
  })

  it("come in the sizes a tab uses, for browsers that take no SVG", () => {
    const ico = fs.readFileSync(file("favicon.ico"))
    expect(Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.readUInt8(6 + 16 * i))).toEqual([16, 32, 48])
  })
})
