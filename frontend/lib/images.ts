import "server-only"

import { createHash } from "node:crypto"
import { existsSync, realpathSync, statSync } from "node:fs"
import { copyFile, mkdir, readFile, rename } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"

/*
 * Image files for the pages, made at build time in public/_img, which the
 * export copies out. Names carry a hash, so the server can let browsers keep
 * them for good.
 */

const ROOT = process.cwd()
const OUT = path.join(ROOT, "public/_img")
const QUALITY = 80
const TYPES = [".avif", ".jpeg", ".jpg", ".png", ".svg", ".webp"]

/**
 * The file's real path, if it is a file inside one of these folders of the
 * project once every `..` and symlink is followed. A content file must not be
 * able to publish anything else on the machine that builds the site.
 */
export function fileInside(file: string, ...folders: string[]): string | undefined {
  try {
    const real = realpathSync(file)
    const inside = folders.some(f => real.startsWith(realpathSync(path.join(ROOT, f)) + path.sep))
    return inside && statSync(real).isFile() ? real : undefined
  } catch {
    return undefined // not there, or not readable
  }
}

/**
 * The full path of an image named in a content file, either relative to that
 * file's folder or as `@assets/...`. Throws unless it is there to be used, in
 * assets/ or content/.
 */
export function resolveImage(value: string, dir: string): string {
  if (!value) throw new Error("the image has no path")
  const named = value.startsWith("@assets/")
    ? path.join(ROOT, "assets", value.slice("@assets/".length))
    : path.resolve(dir, value)
  const file = fileInside(named, "assets", "content")
  if (!file) throw new Error(`no such image in assets/ or content/: ${value}`)
  if (!TYPES.includes(path.extname(file).toLowerCase()))
    throw new Error(`not an image type the site can use (${TYPES.join(", ")}): ${value}`)
  return file
}

export interface ResponsiveImage {
  /** The image at its full width. */
  src: string
  /** Empty for an SVG. */
  srcSet: string
  /** The full size, in pixels. */
  width: number
  height: number
}

/**
 * Writes the image as WebP at each width and at its full width. A width past
 * the source's becomes the source's: a w descriptor wider than the file it
 * points at makes the browser pick badly. An SVG is copied unchanged.
 */
export async function responsive(file: string, widths: number[]): Promise<ResponsiveImage> {
  const source = await readFile(file)
  const { ext, name } = path.parse(file)
  const { width, height } = (await sharp(source).metadata()).autoOrient

  if (ext.toLowerCase() === ".svg") {
    const src = await write(`${name}-${hash(source)}.svg`, tmp => copyFile(file, tmp))
    return { src, srcSet: "", width, height }
  }

  const id = hash(source, `webp ${QUALITY}`)
  // Both sides given: with the width alone, sharp squeezes the picture a
  // fraction of a pixel to land on a whole height.
  const resize = (w: number) =>
    write(`${name}-${w}-${id}.webp`, tmp =>
      sharp(source).autoOrient().resize(w, Math.round((height * w) / width)).webp({ quality: QUALITY }).toFile(tmp))

  const wanted = [...new Set(widths.map(w => Math.min(w, width)))]
  const srcSet = await Promise.all(wanted.map(async w => `${await resize(w)} ${w}w`))
  return { src: await resize(width), srcSet: srcSet.join(", "), width, height }
}

function hash(...parts: (string | Buffer)[]) {
  const h = createHash("sha256")
  for (const part of parts) h.update(part)
  return h.digest("hex").slice(0, 10)
}

let count = 0

/**
 * Makes the file if it isn't there yet, and returns its address. Pages build
 * in several processes at once, so it appears under its real name only when
 * complete.
 */
async function write(name: string, make: (tmp: string) => Promise<unknown>): Promise<string> {
  const dest = path.join(OUT, name)
  if (!existsSync(dest)) {
    await mkdir(OUT, { recursive: true })
    const tmp = path.join(OUT, `.${process.pid}-${count++}-${name}`)
    await make(tmp)
    await rename(tmp, dest)
  }
  return `/_img/${encodeURIComponent(name)}`
}
