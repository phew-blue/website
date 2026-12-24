import { existsSync, readFileSync, statSync } from "node:fs"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import path from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { compare, snapshot } from "../scripts/site-snapshot.mjs"

type Snapshot = Awaited<ReturnType<typeof snapshot>>

const OUT = path.join(import.meta.dirname, "../out")
const built = existsSync(path.join(OUT, "index.html"))
// CI builds first. There, a missing build must not pass as a skipped test.
if (!built && process.env.CI) throw new Error("there is no build in frontend/out: run `pnpm build` before `pnpm test`")
if (!built) console.warn("snapshot.test.ts skipped: there is no build in frontend/out, run `pnpm build` first")

// Just enough of a server: the file, a folder's index.html, or the 404 page.
const server = createServer((req, res) => {
  const file = path.join(OUT, new URL(req.url!, "http://localhost").pathname)
  const found = [file, path.join(file, "index.html")].find(f => existsSync(f) && statSync(f).isFile())
  res.writeHead(found ? 200 : 404).end(readFileSync(found ?? path.join(OUT, "404.html")))
})

const listen = (s: Server) => new Promise<void>(resolve => s.listen(0, "127.0.0.1", resolve))
const address = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`

const baseline: Snapshot = JSON.parse(readFileSync(path.join(import.meta.dirname, "baseline.json"), "utf8"))

describe.skipIf(!built)("the built site", () => {
  beforeAll(() => listen(server))
  afterAll(() => { server.close() })

  it("says what test/baseline.json says", async () => {
    expect(compare(baseline, await snapshot(address(server)))).toEqual([])
  })
})

describe("compare", () => {
  /** The differences found once the baseline is changed like this. */
  const after = (change: (site: Snapshot) => void) => {
    const site = structuredClone(baseline)
    change(site)
    return compare(baseline, site)
  }

  it("finds nothing when nothing changed", () => {
    expect(after(() => {})).toEqual([])
  })

  it("reports changed text", () => {
    expect(after(site => { site.pages["/"].text += "!" })).toEqual([expect.stringMatching(/^pages > \/ > text: /)])
  })

  it("reports a missing page", () => {
    expect(after(site => { delete site.pages["/blog/"] })).toEqual([expect.stringMatching(/^pages > \/blog\/: .* got undefined$/)])
  })

  it("reports a twitter:title that doesn't repeat og:title, and only that", () => {
    const { tags } = baseline.pages["/"]
    expect(after(site => { site.pages["/"].tags["twitter:title"] = tags["og:title"] })).toEqual([])
    expect(after(site => { site.pages["/"].tags["twitter:title"] = "Something else" }))
      .toEqual(['pages > / > tags > twitter:title: expected undefined, got "Something else"'])
  })

  it("reports noindex on a real page, but not on the 404 page", () => {
    expect(after(site => { site.pages["/nope"].robots = "noindex" })).toEqual([])
    expect(after(site => { site.pages["/software/"].robots = "noindex" }))
      .toEqual(['pages > /software/ > robots: expected null, got "noindex"'])
  })
})

describe("snapshot", () => {
  const files: Record<string, string> = {}
  const site = createServer((req, res) => {
    const body = files[req.url!]
    res.writeHead(body === undefined ? 404 : 200).end(body)
  })
  beforeAll(() => listen(site))
  afterAll(() => { site.close() })
  beforeEach(() => {
    for (const name of Object.keys(files)) delete files[name]
    Object.assign(files, {
      "/sitemap-index.xml": "<loc>https://phew.blue/sitemap-0.xml</loc>",
      "/sitemap-0.xml": "<loc>https://phew.blue/</loc>",
      "/robots.txt": "",
      "/og-image.png": "",
      "/favicon.svg": "",
      "/": '<meta name="robots" content="noindex"><main><img src="/a.png" alt="A"></main>',
      "/a.png": "an image",
    })
  })

  it("records the robots tag, and an image's description without its address", async () => {
    expect((await snapshot(address(site))).pages["/"]).toMatchObject({ robots: "noindex", images: ["A"] })
  })

  it("fails on an image that isn't there", async () => {
    delete files["/a.png"]
    await expect(snapshot(address(site))).rejects.toThrow("/a.png: status 404")
  })
})
