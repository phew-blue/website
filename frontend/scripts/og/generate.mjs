/*
 * Renders public/og-image.png, the 1200x630 card social platforms show when a
 * phew.blue link is shared. They need a raster and the brand logo is an SVG, so
 * this puts it over the site's own background and type.
 *
 * Headless Chrome does the rendering, not an SVG rasteriser, because the card
 * needs real Geist text and only a browser loads the site's woff2. The
 * @font-face rule comes from the build, so the card uses exactly the font file
 * the site ships.
 *
 *   pnpm build && pnpm run og
 *
 * Needs a Chrome or Chromium binary: set CHROME_BIN if it isn't on PATH as
 * chromium, and LD_LIBRARY_PATH if it needs system libraries from elsewhere.
 */
import { execFile } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import sharp from "sharp"

const root = path.resolve(import.meta.dirname, "../..")
const SITE = path.join(root, "out")
const OUT = path.join(root, "public/og-image.png")

if (!fs.existsSync(path.join(SITE, "index.html"))) {
  console.error("no page build in frontend/out: run `pnpm build` first")
  process.exit(1)
}

// Next puts the rules in a stylesheet with font addresses relative to it, and
// names each font after its constant in app/layout.tsx.
const page = fs.readFileSync(path.join(SITE, "index.html"), "utf8")
const face = [...page.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)]
  .flatMap(([, href]) => (fs.readFileSync(path.join(SITE, href), "utf8").match(/@font-face\{[^}]*\}/g) ?? [])
    .map(rule => rule.replace(/url\(([^)]+)\)/g, (_, url) => `url(${new URL(url, `http://site${href}`).pathname})`)))
  .find(rule => rule.includes("font-family:geistSans;"))
if (!face) {
  console.error("no @font-face rule for geistSans in the build: did the fonts in app/layout.tsx change?")
  process.exit(1)
}
const card = fs.readFileSync(path.join(import.meta.dirname, "card.html"), "utf8")
  .replace("{{FONT_FACE}}", face.replace("font-family:geistSans;", "font-family:Geist;"))

const TYPES = { ".svg": "image/svg+xml", ".woff2": "font/woff2" }
const server = http.createServer((req, res) => {
  if (req.url === "/card") return res.writeHead(200, { "Content-Type": "text/html" }).end(card)
  fs.readFile(path.join(SITE, decodeURIComponent(req.url)), (err, data) => {
    if (err) return res.writeHead(404).end()
    res.writeHead(200, { "Content-Type": TYPES[path.extname(req.url)] ?? "application/octet-stream" }).end(data)
  })
})

const shoot = args => new Promise((resolve, reject) => {
  const child = execFile(process.env.CHROME_BIN ?? "chromium", args, { timeout: 60_000 })
  child.on("error", reject)
  child.on("exit", code => (code === 0 ? resolve() : reject(new Error(`exit code ${code}`))))
})

// Port 0: the system picks a free one, so a stray dev server can't block this.
// Chrome must start asynchronously: execFileSync would block this process, and
// the server in it could then never answer Chrome.
server.listen(0, "127.0.0.1", async () => {
  // A throwaway profile, so a stale lock in the default one can't block the run.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "og-chrome-"))
  const shot = path.join(tmp, "card.png")
  try {
    await shoot([
      "--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
      `--user-data-dir=${tmp}`,
      "--no-first-run", "--no-default-browser-check",
      "--force-device-scale-factor=1", "--window-size=1200,630",
      // Let the font finish loading before the picture is taken.
      "--virtual-time-budget=3000",
      `--screenshot=${shot}`,
      `http://127.0.0.1:${server.address().port}/card`,
    ])
    // Chrome's PNG encoder is fast, not small.
    const { size } = await sharp(shot).png({ compressionLevel: 9 }).toFile(OUT)
    console.log(`public/og-image.png: 1200x630, ${Math.round(size / 1024)} kB`)
  } catch (err) {
    console.error(`could not make the card: ${err.message}`)
    console.error("Set CHROME_BIN to a Chrome or Chromium binary.")
    process.exitCode = 1
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
    server.close()
  }
})
