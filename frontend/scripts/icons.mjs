/*
 * Makes the site's icons from the symbol: the tab icon, the one for a phone's
 * home screen, and those the manifest names. Run it after changing one of the
 * numbers below, look at the result, then put the new SHA-256 of favicon.svg in
 * test/baseline.json.
 *
 *   pnpm run icons
 *
 * The symbol's own line is a single faint pixel in a tab, so there it is drawn
 * bolder. On a tile it is big enough to be nearly itself.
 */
import fs from "node:fs"
import path from "node:path"
import sharp from "sharp"

const PUBLIC = path.join(import.meta.dirname, "../public")
const BLUE = "#0092ca"
/** The page's background in the dark (--bg). */
const TILE = "#0a121d"

/** The symbol, 480 by 512. */
const SYMBOL =
  "M452.305,306.484L153.883,486.5c-2.73,2.156-6.137,3.5-9.887,3.5c-8.844,0-16.004-7.156-16.004-16c0-6.047,3.43-11.25,8.379-13.977l299.355-181.977c1.617-1.039,3.211-2.219,4.648-3.656c10.156-10.156,10.156-26.625,0-36.777c-1.578-1.578-3.32-2.871-5.172-3.984L109.195,35.473c-4.254-2.191-9.043-3.465-14.137-3.465c-17.152,0-31.07,13.906-31.07,31.055V408c0,8.844-7.16,16-16.004,16C39.156,424,32,416.844,32,408V62.379C32,27.938,59.914,0,94.375,0c11.305,0,21.852,3.074,31,8.328l326.797,197.121C468.875,216.086,480,234.723,480,256C480,277.219,468.938,295.812,452.305,306.484z" +
  "M79.988,480.016c8.844,0,16,7.156,16,16c0,8.828-7.156,15.984-16,15.984c-8.824,0-16-7.156-16-15.984C63.988,487.172,71.164,480.016,79.988,480.016z"

/** The symbol in the middle of a square of this size, its line made bolder by `bolder`. */
function draw({ size, bolder, tile }) {
  const [left, top] = [256 - size / 2, 256 - size / 2]
  const back = tile ? `<path fill="${tile}" d="M${left} ${top}h${size}v${size}h${-size}z"/>` : ""
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${size} ${size}">${back}<path fill="${BLUE}" stroke="${BLUE}" stroke-width="${bolder}" stroke-linejoin="round" fill-rule="evenodd" d="${SYMBOL}"/></svg>\n`
}

const TAB = draw({ size: 540, bolder: 24 })
/** A phone rounds the corners itself. */
const HOME = draw({ size: 900, bolder: 10, tile: TILE })
/** Android may cut this one to a circle, so the symbol stays well inside. */
const MASKED = draw({ size: 1080, bolder: 10, tile: TILE })

const png = (svg, size) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer()

/** An .ico holding a PNG of each size. */
async function ico(svg, sizes) {
  const images = await Promise.all(sizes.map((size) => png(svg, size)))
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  let at = head.length
  images.forEach((image, i) => {
    const entry = 6 + 16 * i
    head.writeUInt8(sizes[i], entry)
    head.writeUInt8(sizes[i], entry + 1)
    head.writeUInt16LE(1, entry + 4)
    head.writeUInt16LE(32, entry + 6)
    head.writeUInt32LE(image.length, entry + 8)
    head.writeUInt32LE(at, entry + 12)
    at += image.length
  })
  return Buffer.concat([head, ...images])
}

const files = {
  "favicon.svg": TAB,
  "favicon.ico": await ico(TAB, [16, 32, 48]),
  "apple-touch-icon.png": await png(HOME, 180),
  "icons/icon-192.png": await png(HOME, 192),
  "icons/icon-512.png": await png(HOME, 512),
  "icons/icon-512-maskable.png": await png(MASKED, 512),
}
for (const [name, data] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(PUBLIC, name)), { recursive: true })
  fs.writeFileSync(path.join(PUBLIC, name), data)
  console.log(`${name}: ${data.length} bytes`)
}
