import "server-only"

import path from "node:path"
import rehypeShiki from "@shikijs/rehype"
import type { Element, Root } from "hast"
import rehypeSlug from "rehype-slug"
import rehypeStringify from "rehype-stringify"
import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import remarkRehype from "remark-rehype"
import remarkSmartypants from "remark-smartypants"
import { unified } from "unified"
import { visit } from "unist-util-visit"

import { fileInside, resolveImage, responsive } from "./images"

const ROOT = process.cwd()

/** Makes the sizes of every image in the text, and fails on one that isn't there. */
function rehypeImages() {
  return async (tree: Root, { path: file }: { path: string }) => {
    const images: Element[] = []
    visit(tree, node => {
      if (node.type === "element" && node.tagName === "img") images.push(node)
      // Raw HTML isn't parsed, so a picture in it would ship unchecked.
      if (node.type === "raw" && /<(img|picture|source)\b/i.test(node.value))
        throw new Error(`${path.relative(ROOT, file)}: write images as ![alt](path), not as HTML: ${node.value}`)
    })
    for (const { properties } of images) {
      const src = String(properties.src)
      try {
        Object.assign(properties, await imageProperties(src, path.dirname(file)))
      } catch (err) {
        throw new Error(`${path.relative(ROOT, file)}: image ${src}: ${(err as Error).message}`)
      }
    }
  }
}

async function imageProperties(url: string, dir: string) {
  if (url.startsWith("https://")) return {}
  const src = decodeURIComponent(url) // Markdown has encoded spaces and the like
  if (src.startsWith("/")) {
    if (!fileInside(path.join(ROOT, "public", src), "public")) throw new Error("not in public/")
    return {}
  }
  const { srcSet, ...image } = await responsive(resolveImage(src, dir), [480, 960, 1440])
  return {
    ...image,
    loading: "lazy",
    // Text and images span the page, 72rem at most (--measure). An SVG has one file for every size.
    ...(srcSet && { srcSet, sizes: "(max-width: 75rem) 100vw, 72rem" }),
  }
}

// Other raw HTML in a content file passes through as written: the files are
// the site's own, never a visitor's.
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkSmartypants)
  .use(remarkRehype, { allowDangerousHtml: true })
  // Code blocks carry both palettes; globals.css picks one by the device's scheme.
  .use(rehypeShiki, {
    themes: { light: "github-light", dark: "github-dark" },
    defaultColor: false,
    // A block with no language, or one Shiki doesn't know, still gets the
    // palettes' plain text colour.
    defaultLanguage: "plaintext",
    fallbackLanguage: "plaintext",
    // Load a language when a block uses it. Loading them all takes seconds.
    langs: [],
    lazy: true,
  })
  .use(rehypeSlug)
  .use(rehypeImages)
  .use(rehypeStringify, { allowDangerousHtml: true })

/** Markdown to HTML, at build time. `file` is where it came from: its images are relative to that. */
export async function renderMarkdown(src: string, file: string): Promise<string> {
  return String(await processor.process({ value: src, path: file }))
}
