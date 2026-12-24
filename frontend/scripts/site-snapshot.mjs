/*
 * Records what a visitor and a search engine get from the site, page by page,
 * to compare one version of it with another:
 *
 *   node scripts/site-snapshot.mjs <base-url>                  prints the record
 *   node scripts/site-snapshot.mjs <base-url> --out <file>     writes it
 *   node scripts/site-snapshot.mjs <base-url> --compare <file> lists the differences, exit code 1 if any
 *
 * Release data comes from GitHub and changes by itself, so it is left out.
 */
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { parse } from "node-html-parser"

/** Whole elements left out: release data, the licence (GitHub's too), and what is never shown. */
const LEFT_OUT = '[data-gh], [class*="band-meta"] > .muted, [hidden], script, style, noscript, template'

/** Tags Next adds by itself. They may be missing from the record compared with, and must repeat these. */
const ADDED = { "twitter:title": "og:title", "twitter:description": "og:description" }

/** An address with no page. Next marks the 404 page noindex, which is right there and nowhere else. */
const NO_PAGE = "/nope"

/** Everything recorded about the site at this address. Throws if a request or a redirect would leave it. */
export async function snapshot(base) {
  const { origin } = new URL(base)

  async function get(address) {
    let url = new URL(address, origin)
    let status
    for (let hops = 0; hops < 5; hops++) {
      if (url.origin !== origin) throw new Error(`${address} leads to ${url.origin}, not ${origin}`)
      const res = await fetch(url, { redirect: "manual" })
      // The first answer's, so that a page turned into a redirect shows as a difference.
      status ??= res.status
      const location = res.headers.get("location")
      if (!location) return { status, body: Buffer.from(await res.arrayBuffer()) }
      url = new URL(location, url)
    }
    throw new Error(`${address}: too many redirects`)
  }
  async function getFile(address) {
    const { status, body } = await get(address)
    if (status !== 200) throw new Error(`${address}: status ${status}`)
    return body
  }
  const locs = async address => parse(String(await getFile(address))).querySelectorAll("loc").map(l => l.text.trim())
  const hash = async address => createHash("sha256").update(await getFile(address)).digest("hex")

  const sitemaps = await locs("/sitemap-index.xml")
  const sitemap = (await Promise.all(sitemaps.map(loc => locs(new URL(loc).pathname)))).flat().sort()
  /** @type {Record<string, any>} */
  const pages = {}
  const images = new Set()
  // The sitemap names the live site whatever the host, so only its paths are used.
  for (const path of [...sitemap.map(loc => new URL(loc).pathname), NO_PAGE]) {
    const { status, body } = await get(path)
    const { srcs, ...page } = readPage(String(body))
    pages[path] = { status, ...page }
    for (const src of srcs) {
      if (!src) throw new Error(`${path}: an image has no address`)
      const url = new URL(src, new URL(path, origin))
      // An image on another site is not this one's to check.
      if (url.origin === origin) images.add(url.pathname + url.search)
    }
  }
  // They have to be there, but their addresses change with every way of building the site, so those aren't recorded.
  for (const image of images) await getFile(image)
  return {
    pages,
    robots: String(await getFile("/robots.txt")),
    sitemaps,
    sitemap,
    files: { "/og-image.png": await hash("/og-image.png"), "/favicon.svg": await hash("/favicon.svg") },
  }
}

function readPage(html) {
  // Without this setting the parser takes the markup inside <pre> for text.
  const root = parse(html, { blockTextElements: { script: true, style: true } })
  const attr = (el, name) => el.getAttribute(name) ?? null
  // One value, or a list when a tag that belongs there once is repeated.
  const only = values => (values.length > 1 ? values : values[0] ?? null)
  const jsonLd = root.querySelectorAll('script[type="application/ld+json"]').map(s => JSON.parse(s.rawText))

  const tags = {}
  for (const meta of root.querySelectorAll("meta")) {
    const name = attr(meta, "property") ?? attr(meta, "name")
    if (/^(og|twitter):/.test(name)) (tags[name] ??= []).push(attr(meta, "content"))
  }

  const head = {
    title: only(root.querySelectorAll("head title").map(t => t.text)),
    description: only(root.querySelectorAll('meta[name="description"]').map(m => attr(m, "content"))),
    robots: only(root.querySelectorAll('meta[name="robots"]').map(m => attr(m, "content"))),
    canonical: only(root.querySelectorAll('link[rel="canonical"]').map(l => attr(l, "href"))),
    tags: Object.fromEntries(Object.entries(tags).map(([name, values]) => [name, only(values)])),
    jsonLd,
  }
  root.querySelectorAll(LEFT_OUT).forEach(el => el.remove())
  const images = root.querySelectorAll("img")
  return {
    ...head,
    // All spaces go: Astro writes some between elements and JSX doesn't.
    text: only(root.querySelectorAll("main").map(m => m.text.replace(/\s+/g, ""))),
    links: root.querySelectorAll("a").map(a => ({ href: attr(a, "href"), target: attr(a, "target"), rel: attr(a, "rel") })),
    images: images.map(i => attr(i, "alt")),
    srcs: images.map(i => attr(i, "src")),
  }
}

/** One line for each difference between two records. */
export function compare(want, got) {
  got = structuredClone(got)
  for (const [path, page] of Object.entries(got.pages)) {
    const wanted = want.pages[path]?.tags ?? {}
    for (const [name, source] of Object.entries(ADDED))
      if (!(name in wanted) && page.tags[name] === page.tags[source]) delete page.tags[name]
  }
  const wanted = want.pages[NO_PAGE], found = got.pages[NO_PAGE]
  if (wanted?.robots === null && found?.robots === "noindex") found.robots = null
  return differences(want, got, "")
}

function differences(want, got, where) {
  if (want && got && typeof want === "object" && typeof got === "object" && Array.isArray(want) === Array.isArray(got))
    return [...new Set([...Object.keys(want), ...Object.keys(got)])]
      .flatMap(key => differences(want[key], got[key], where ? `${where} > ${key}` : key))
  if (want === got) return []
  if (typeof want === "string" && typeof got === "string") {
    // Long texts: from just before the first character that differs.
    let i = 0
    while (want[i] === got[i]) i++
    const part = s => JSON.stringify(s.slice(Math.max(0, i - 30), i + 60))
    return [`${where}: expected ${part(want)}, got ${part(got)}`]
  }
  return [`${where}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`]
}

async function main([base, option, file]) {
  if (!base || (option && !(["--out", "--compare"].includes(option) && file))) {
    console.error("usage: site-snapshot.mjs <base-url> [--out <file> | --compare <file>]")
    return 2
  }
  const got = await snapshot(base)
  if (option === "--compare") {
    const found = compare(JSON.parse(readFileSync(file, "utf8")), got)
    for (const line of found) console.log(line)
    console.log(`${Object.keys(got.pages).length} pages, ${found.length} differences`)
    return found.length ? 1 : 0
  }
  const json = JSON.stringify(got, null, 2) + "\n"
  if (option === "--out") writeFileSync(file, json)
  else process.stdout.write(json)
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = await main(process.argv.slice(2))
