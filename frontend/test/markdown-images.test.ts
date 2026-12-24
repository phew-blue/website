import { copyFileSync, existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { beforeAll, describe, expect, it, vi } from "vitest"

// A small site of its own, so that test images don't end up in the next build.
const root = mkdtempSync(join(tmpdir(), "markdown-"))
vi.spyOn(process, "cwd").mockReturnValue(root)
const { renderMarkdown } = await import("@/lib/markdown")

const file = join(root, "content/blog/post.md")
const render = (src: string) => renderMarkdown(src, file)

beforeAll(async () => {
  for (const dir of ["content/blog", "assets/photos", "public"]) mkdirSync(join(root, dir), { recursive: true })
  const photo = await sharp({ create: { width: 1000, height: 500, channels: 3, background: "#0a64a0" } }).png().toBuffer()
  for (const p of ["content/blog/near.png", "assets/photos/far.png", "assets/two words.png", "public/there.png"])
    writeFileSync(join(root, p), photo)
  // Pictures the site must not publish, and ways to reach them.
  mkdirSync(join(root, "assets-old"))
  for (const p of ["secret.png", "assets-old/secret.png"]) writeFileSync(join(root, p), photo)
  symlinkSync(join(root, "secret.png"), join(root, "assets/link.png"))
  symlinkSync(join(root, "secret.png"), join(root, "public/link.png"))
  writeFileSync(join(root, "assets/broken.png"), "not a picture")
  copyFileSync(join(import.meta.dirname, "../assets/software/icons/scan.svg"), join(root, "assets/icon.svg"))
})

/** The attributes of the only img in the HTML. */
function img(html: string) {
  const tags = html.match(/<img [^>]*>/g) ?? []
  expect(tags).toHaveLength(1)
  return Object.fromEntries([...tags[0]!.matchAll(/([a-z]+)="([^"]*)"/g)].map(m => [m[1], m[2]]))
}

describe("an image in the text", () => {
  it.each([
    ["near", "./near.png"],
    ["near", "near.png"],
    ["far", "../../assets/photos/far.png"],
    ["far", "@assets/photos/far.png"],
    ["two words", "<@assets/two words.png>"],
  ])("is resized and sized: %s from %s", async (name, src) => {
    const a = img(await render(`![A photo](${src})`))
    expect(a).toMatchObject({ alt: "A photo", width: "1000", height: "500", loading: "lazy" })
    const set = a.srcset.split(", ").map(s => s.split(" "))
    expect(set.map(s => s[1])).toEqual(["480w", "960w", "1000w"])
    for (const url of [a.src, ...set.map(s => s[0])]) {
      expect(url).not.toContain(" ")
      expect(decodeURI(url)).toMatch(new RegExp(`^/_img/${name}-\\d+-[0-9a-f]+\\.webp$`))
      expect(existsSync(join(root, "public", decodeURI(url)))).toBe(true)
    }
  })

  it("is copied when it is an SVG", async () => {
    const a = img(await render("![An icon](@assets/icon.svg)"))
    expect(a.src).toMatch(/^\/_img\/icon-[0-9a-f]+\.svg$/)
    expect(a).toMatchObject({ alt: "An icon", loading: "lazy" })
    expect(a).not.toHaveProperty("srcset")
    expect(a).not.toHaveProperty("sizes")
  })

  it.each(["https://example.com/a.png", "/there.png"])("passes %s through", async src => {
    expect(img(await render(`![x](${src})`))).toEqual({ src, alt: "x" })
  })

  it.each(["./gone.png", "@assets/gone.png", "/gone.png", "http://example.com/a.png", "@assets/broken.png", "@assets/photos"])(
    "fails for %s, naming the file and the source",
    async src => {
      const error = await render(`![x](${src})`).then(() => "no error", e => String(e.message))
      expect(error).toContain("content/blog/post.md")
      expect(error).toContain(src)
    },
  )

  it.each([
    "../../secret.png",
    "%2e%2e/%2e%2e/secret.png",
    "@assets/../secret.png",
    "@assets/../assets-old/secret.png",
    "../../assets-old/secret.png",
    "@assets/link.png",
    "/link.png",
    "/../secret.png",
    "/../assets/photos/far.png",
    "/%2e%2e/assets/photos/far.png",
    "/..%2fassets%2fphotos%2ffar.png",
    "/../public/../there.png",
  ])("never publishes a file from outside its folders: %s", async src => {
    const error = await render(`![x](${src})`).then(() => "no error", e => String(e.message))
    expect(error).toContain("content/blog/post.md")
    expect(error).toContain(src)
    expect(error).not.toContain(root)
  })

  it("fails when written as HTML, which nothing would check", async () => {
    await expect(render('<img src="./near.png">')).rejects.toThrow(/post\.md[^]*<img/)
    await expect(render('Text <img src="./near.png"> text')).rejects.toThrow(/post\.md[^]*<img/)
  })
})
