import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { liveRepoData, MAX_CHANGELOG_ENTRIES, parseChangelog } from "@/lib/github"
import { buildRepoData } from "@/lib/github-build"

// Expected values below came from running the Astro site's parseChangelog on the same input.
describe("parseChangelog", () => {
  it("reads grouped notes, taking the type from the heading", () => {
    const body = `## What's Changed

### Features
- a visible icon by @someone in https://github.com/phew-blue/x/pull/12
* split view

### Fixes
- keep the last good frame

### Improvements
- faster start

### Documentation
- reword the readme

### Maintenance
- tidy up

## New Contributors
- @someone made their first contribution
`
    expect(parseChangelog(body)).toEqual([
      { type: "feat", text: "a visible icon" },
      { type: "feat", text: "split view" },
      { type: "fix", text: "keep the last good frame" },
      { type: "feat", text: "faster start" },
    ])
  })

  it("reads a raw git log, without noise scopes, chores, hashes or attribution", () => {
    const body = `- feat(ui): dark mode (abc1234)
- fix: crash on start (0123456789abcdef0123456789abcdef01234567)
- feat(deps): update vitest monorepo 4.1.2 -> 4.1.4 (abc1234)
- fix(Container): bump base image
- chore: tidy
- docs: reword
- feat(api)!: new endpoint by @some-one in https://github.com/phew-blue/x/pull/3
* fix(grid): no gap (keep this)
not a change
`
    expect(parseChangelog(body)).toEqual([
      { type: "feat", text: "dark mode" },
      { type: "fix", text: "crash on start" },
      { type: "feat", text: "new endpoint" },
      { type: "fix", text: "no gap (keep this)" },
    ])
  })

  it.each([
    ["grouped", "### Features\n", "- "],
    ["raw", "", "- feat: "],
  ])("stops after 8 entries (%s)", (_, start, bullet) => {
    const body = start + Array.from({ length: 10 }, (_, i) => `${bullet}change ${i + 1}`).join("\n")
    const texts = parseChangelog(body).map(e => e.text)
    expect(texts).toHaveLength(MAX_CHANGELOG_ENTRIES)
    expect(texts.at(-1)).toBe("change 8")
  })

  it("trusts the headings even when they hold nothing to show", () => {
    expect(parseChangelog("### Maintenance\n- x\n\n- feat: hidden")).toEqual([])
    expect(parseChangelog("")).toEqual([])
  })
})

const empty = (repo: string) => ({
  repo,
  description: null,
  language: null,
  license: null,
  release: null,
  releases: [],
})

const repoJson = { description: "A tool", language: "Go", license: { spdx_id: "MIT" } }
const releasesJson = [
  { tag_name: "v3", published_at: "2026-03-01T00:00:00Z", draft: true, prerelease: false, body: null },
  {
    tag_name: "v2",
    published_at: "2026-02-01T00:00:00Z",
    draft: false,
    prerelease: true,
    body: "- fix: a thing",
    assets: [{ name: "setup.exe", size: 5, browser_download_url: "https://example.com/setup.exe" }],
  },
]
const answer = async (url: string) => Response.json(url.includes("/releases") ? releasesJson : repoJson)
const parsed = (repo: string) => {
  const v2 = {
    tag: "v2",
    publishedAt: "2026-02-01T00:00:00Z",
    prerelease: true,
    changelog: [{ type: "fix", text: "a thing" }],
    assets: [{ name: "setup.exe", size: 5, downloadUrl: "https://example.com/setup.exe" }],
  }
  return { repo, description: "A tool", language: "Go", license: "MIT", release: v2, releases: [v2] }
}

const fetchMock = vi.fn()
let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  warn = vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

// buildRepoData remembers each repo, so every test asks for a different one.
describe("buildRepoData", () => {
  it("asks GitHub with the token, once per repo", async () => {
    vi.stubEnv("GITHUB_TOKEN", "test-token")
    fetchMock.mockImplementation(answer)
    const [a, b] = await Promise.all([buildRepoData("o/once"), buildRepoData("o/once")])
    expect(a).toEqual(parsed("o/once"))
    expect(b).toBe(a)
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual([
      "https://api.github.com/repos/o/once",
      "https://api.github.com/repos/o/once/releases?per_page=5",
    ])
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer test-token")
  })

  it("gives the empty shape and warns when fetch rejects", async () => {
    fetchMock.mockRejectedValue(new Error("offline"))
    expect(await buildRepoData("o/offline")).toEqual(empty("o/offline"))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("o/offline"))
  })

  it("gives the empty shape and warns when GitHub refuses", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 403 }))
    expect(await buildRepoData("o/limited")).toEqual(empty("o/limited"))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("403"))
  })
})

/** A fetch that never answers, and only ends when its timeout does. */
function hang() {
  const timeouts: AbortController[] = []
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
    timeouts.push(new AbortController())
    return timeouts.at(-1)!.signal
  })
  fetchMock.mockImplementation((_, init) => new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => reject(init.signal.reason))
  }))
  return { timeout, expire: () => timeouts.forEach(t => t.abort(new DOMException("timed out", "TimeoutError"))) }
}

describe.each([
  ["buildRepoData", buildRepoData, "o/slow-build"],
  ["liveRepoData", liveRepoData, "o/slow-live"],
])("%s when GitHub doesn't answer", (_, get, repo) => {
  it("gives up after 15 seconds with the empty shape and a warning", async () => {
    const { timeout, expire } = hang()
    const data = get(repo)
    expect(timeout.mock.calls).toEqual([[15_000], [15_000]])
    expire()
    expect(await data).toEqual(empty(repo))
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(repo))
  })
})

describe("liveRepoData", () => {
  it("works in browsers without AbortSignal.timeout", async () => {
    vi.stubGlobal("AbortSignal", class {})
    fetchMock.mockImplementation(answer)
    expect(await liveRepoData("o/old-browser")).toEqual(parsed("o/old-browser"))
  })

  it("asks this site's own mirror, never with a token", async () => {
    vi.stubEnv("GITHUB_TOKEN", "test-token")
    fetchMock.mockImplementation(answer)
    expect(await liveRepoData("o/live")).toEqual(parsed("o/live"))
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual([
      "/api/gh/o/live",
      "/api/gh/o/live/releases?per_page=5",
    ])
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("test-token")
  })
})
