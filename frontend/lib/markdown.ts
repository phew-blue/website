import rehypeShiki from "@shikijs/rehype"
import rehypeSlug from "rehype-slug"
import rehypeStringify from "rehype-stringify"
import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import remarkRehype from "remark-rehype"
import remarkSmartypants from "remark-smartypants"
import { unified } from "unified"

// Raw HTML in a content file passes through as written: the files are the
// site's own, never a visitor's.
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
  .use(rehypeStringify, { allowDangerousHtml: true })

/** Markdown to HTML, at build time. */
export async function renderMarkdown(src: string): Promise<string> {
  return String(await processor.process(src))
}
