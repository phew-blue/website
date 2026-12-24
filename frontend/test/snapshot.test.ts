import { existsSync, readFileSync, statSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { compare, snapshot } from "../scripts/site-snapshot.mjs"

const OUT = path.join(import.meta.dirname, "../out")
const built = existsSync(path.join(OUT, "index.html"))
if (!built) console.warn("snapshot.test.ts skipped: there is no build in frontend/out, run `pnpm build` first")

// Just enough of a server: the file, a folder's index.html, or the 404 page.
const server = createServer((req, res) => {
  const file = path.join(OUT, new URL(req.url!, "http://localhost").pathname)
  const found = [file, path.join(file, "index.html")].find(f => existsSync(f) && statSync(f).isFile())
  res.writeHead(found ? 200 : 404).end(readFileSync(found ?? path.join(OUT, "404.html")))
})

describe.skipIf(!built)("the built site", () => {
  beforeAll(() => new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)))
  afterAll(() => { server.close() })

  it("says what test/baseline.json says", async () => {
    const baseline = JSON.parse(readFileSync(path.join(import.meta.dirname, "baseline.json"), "utf8"))
    const { port } = server.address() as AddressInfo
    expect(compare(baseline, await snapshot(`http://127.0.0.1:${port}`))).toEqual([])
  })
})
