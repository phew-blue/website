import "server-only"

import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import matter from "gray-matter"
import { parse as parseYaml } from "yaml"
import { z } from "zod"

import { resolveImage } from "./images"

/*
 * The site's content: Markdown and YAML in content/, read at build time. A
 * file that doesn't match its schema, or names an image that isn't there,
 * fails the build with the file and the field.
 */

const ROOT = process.cwd()
const folder = (name: string) => path.join(ROOT, "content", name)

/** An image, loaded as the file's full path, ready for `responsive`. */
const image = (dir: string) =>
  z.string().transform((value, ctx) => {
    try {
      return resolveImage(value, dir)
    } catch (err) {
      ctx.addIssue({ code: "custom", message: (err as Error).message })
      return z.NEVER
    }
  })

const bootSequenceSchema = z.strictObject({
  name: z.string(),
  lines: z.array(z.strictObject({
    type: z.enum(["header", "separator", "line", "ok", "warn"]),
    text: z.string().optional(),
    label: z.string().optional(),
    value: z.string().optional(),
  })),
})

const softwareSchema = (dir: string) => z.strictObject({
  repo: z.string(),
  featured: z.boolean().default(false),
  displayName: z.string(),
  tags: z.array(z.string()).default([]),
  /** The app's icon, a square tile. */
  icon: image(dir).optional(),
  /** One-line description for cards. Falls back to the GitHub description. */
  summary: z.string().optional(),
  screenshots: z.array(z.strictObject({
    src: image(dir),
    alt: z.string(),
  })).default([]),
  /**
   * Install commands, rendered in order. Server apps get a docker pull;
   * desktop apps get their release asset offered as a download instead.
   */
  install: z.array(z.strictObject({
    label: z.string(),
    command: z.string(),
  })).default([]),
  /**
   * Offer the matching release asset as a download button. The value is
   * matched against asset filenames, so "setup" picks up
   * xeebra-ctrl-setup-0.2.0.exe across versions.
   */
  downloadAsset: z.string().optional(),
})

const postSchema = z.strictObject({
  title: z.string(),
  description: z.string().optional(),
  date: z.string(),
  tags: z.array(z.string()).default([]),
  draft: z.boolean().default(false),
})

const portfolioSchema = (dir: string) => z.strictObject({
  title: z.string(),
  description: z.string(),
  company: z.array(z.string()),
  category: z.array(z.string()),
  type: z.enum(["project", "experience"]),
  date: z.string(),
  photo: image(dir).optional(),
  photoPosition: z.string().optional(),
  photoScale: z.number().optional(),
  gradientFrom: z.string().optional(),
  gradientTo: z.string().optional(),
  accentColor: z.string().optional(),
  featured: z.boolean().default(false),
})

interface Entry<T> {
  /** The file's name without its extension, and the last part of its address. */
  id: string
  /** The file's full path. For the build only: don't pass it to a client component. */
  file: string
  data: T
  /** The Markdown below the front matter; empty for YAML files. */
  body: string
}

export type BootSequence = Entry<z.output<typeof bootSequenceSchema>>
export type Software = Entry<z.output<ReturnType<typeof softwareSchema>>>
export type Post = Entry<z.output<typeof postSchema>>
export type Portfolio = Entry<z.output<ReturnType<typeof portfolioSchema>>>

/** Every file with this extension in the folder, checked, in order of id. */
function load<T>(dir: string, ext: ".md" | ".yaml", schema: z.ZodType<T>): Entry<T>[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(name => name.endsWith(ext))
    .sort()
    .map(name => {
      const file = path.join(dir, name)
      if (path.dirname(name) !== ".") throw new Error(`${path.relative(ROOT, file)}: content can't be in a subfolder`)
      const text = readFileSync(file, "utf8")
      try {
        // The {} turns off gray-matter's cache, which forgets a YAML error the second time round.
        const { data, content } = ext === ".md" ? matter(text, {}) : { data: parseYaml(text), content: "" }
        const checked = schema.safeParse(data)
        if (!checked.success) throw new Error(z.prettifyError(checked.error))
        return { id: path.basename(name, ext), file, data: checked.data, body: content }
      } catch (err) {
        throw new Error(`${path.relative(ROOT, file)}: ${err instanceof Error ? err.message : err}`)
      }
    })
}

// Each takes its folder so that tests can point it at another one.

export const bootSequences = (dir = folder("bootSequences")): BootSequence[] =>
  load(dir, ".yaml", bootSequenceSchema)

export const software = (dir = folder("software")): Software[] =>
  load(dir, ".md", softwareSchema(dir))

/** Drafts show in development but never build as live pages. */
export const posts = (dir = folder("blog")): Post[] =>
  load(dir, ".md", postSchema).filter(post => process.env.NODE_ENV !== "production" || !post.data.draft)

export const portfolio = (dir = folder("portfolio")): Portfolio[] =>
  load(dir, ".md", portfolioSchema(dir))
