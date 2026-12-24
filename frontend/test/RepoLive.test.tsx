// @vitest-environment jsdom
import { cleanup, render, renderHook, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { CardRelease, FeaturedRelease, RepoDetails, useRepo } from "@/components/RepoLive"
import type { Release, RepoData } from "@/lib/github"

const REPO = "phew-blue/tool"
const setup = (tag: string) => ({ name: `tool-setup-${tag}.exe`, size: 5 * 1024 * 1024, downloadUrl: `https://example.com/${tag}.exe` })

// Two in the morning on the 1st in UTC is still the month before in Los Angeles.
const v1: Release = {
  tag: "v1.0.0",
  publishedAt: "2026-03-01T02:00:00Z",
  prerelease: false,
  changelog: [{ type: "feat", text: "the first thing" }],
  assets: [],
}
const initial: RepoData = { repo: REPO, description: "A tool", language: "Go", license: "MIT", release: v1, releases: [v1] }
const unreleased: RepoData = { ...initial, release: null, releases: [] }

/** What GitHub says once v2 is out. */
const v2 = (assets: ReturnType<typeof setup>[] = []) => ({
  tag_name: "v2.0.0",
  published_at: "2026-06-01T02:00:00Z",
  draft: false,
  prerelease: true,
  body: "- fix: the second thing",
  assets: assets.map(a => ({ name: a.name, size: a.size, browser_download_url: a.downloadUrl })),
})
const github = (releases: unknown[], repo = () => Response.json({ description: "Changed", license: { spdx_id: "GPL-3.0" } })) =>
  fetchMock.mockImplementation(async (url: string) => (url.includes("/releases") ? Response.json(releases) : repo()))

const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  vi.stubEnv("TZ", "America/Los_Angeles")
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

/** Waits until both answers are in and React has had time to show them. */
const settled = async () => {
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  await new Promise(resolve => setTimeout(resolve, 20))
}
const details = (data = initial, asset = "setup") =>
  render(<RepoDetails initial={data} asset={asset} install="docker pull tool"><p>About the tool</p></RepoDetails>)
const gh = (name: string) => document.querySelector<HTMLElement>(`[data-gh="${name}"]`)!
/** No version pill on show without text in it. */
const noEmptyPills = () => {
  for (const pill of document.querySelectorAll<HTMLElement>(".pill")) if (!pill.hidden) expect(pill.textContent).not.toBe("")
}

describe("useRepo", () => {
  it("gives the built-in data first, then the newer release", async () => {
    github([v2()])
    const { result } = renderHook(() => useRepo(initial))
    expect(result.current).toBe(initial)
    await waitFor(() => expect(result.current.release?.tag).toBe("v2.0.0"))
    expect(result.current.releases).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ["fetch rejects", () => fetchMock.mockRejectedValue(new Error("offline"))],
    ["the answer is a 500", () => fetchMock.mockImplementation(async () => new Response("no", { status: 500 }))],
    ["there are no releases", () => github([])],
  ])("keeps the built-in data when %s", async (_, answer) => {
    answer()
    const { result } = renderHook(() => useRepo(initial))
    await settled()
    expect(result.current).toBe(initial)
  })

  it("never shows one repo's releases as another's", async () => {
    github([v2()])
    const { result, rerender } = renderHook(useRepo, { initialProps: initial })
    await waitFor(() => expect(result.current.release?.tag).toBe("v2.0.0"))
    fetchMock.mockImplementation(() => new Promise(() => {}))
    const other = { ...initial, repo: "phew-blue/other" }
    rerender(other)
    expect(result.current).toBe(other)
  })

  it.each([
    ["fails", () => new Response("no", { status: 500 })],
    ["has changed", undefined],
  ])("keeps the description and licence when the repo's own answer %s", async (_, repo) => {
    github([v2()], repo)
    const { result } = renderHook(() => useRepo(initial))
    await waitFor(() => expect(result.current.release?.tag).toBe("v2.0.0"))
    expect(result.current).toMatchObject({ description: "A tool", license: "MIT", language: "Go" })
  })
})

describe("CardRelease", () => {
  it("shows the version and month, then the newer ones", async () => {
    github([v2()])
    render(<CardRelease initial={initial} />)
    expect([gh("tag").textContent, gh("date-short").textContent]).toEqual(["v1.0.0", "Mar 2026"])
    await screen.findByText("v2.0.0")
    expect(gh("date-short").textContent).toBe("Jun 2026")
  })

  it("shows no empty pill, and shows the first release when it comes", async () => {
    github([v2()])
    render(<CardRelease initial={unreleased} />)
    expect([gh("tag").hidden, gh("date-short").hidden]).toEqual([true, true])
    noEmptyPills()
    await screen.findByText("v2.0.0")
    expect([gh("tag").hidden, gh("date-short").hidden]).toEqual([false, false])
  })
})

describe("RepoDetails", () => {
  it("shows the built-in release, then the newer one", async () => {
    github([v2()])
    details()
    screen.getByText("About the tool")
    screen.getByText("MIT")
    expect(gh("none").hidden).toBe(true)
    expect([gh("tag").textContent, gh("date-long").textContent]).toEqual(["v1.0.0", "1 March 2026"])
    expect(gh("rel-date").textContent).toBe("1 March 2026")
    within(gh("releases")).getByText("the first thing")
    expect(gh("rel-pre").hidden).toBe(true)

    await within(gh("releases")).findByText("the second thing")
    expect([gh("tag").textContent, gh("date-long").textContent]).toEqual(["v2.0.0", "1 June 2026"])
    expect(gh("rel-pre").hidden).toBe(false)
    screen.getByText("MIT")
  })

  it("swaps the install command for the download when a release has the file", async () => {
    github([v2([setup("v2")])])
    details()
    expect([gh("install").hidden, gh("download").hidden]).toEqual([false, true])
    await waitFor(() => expect(gh("download").hidden).toBe(false))
    expect(gh("install").hidden).toBe(true)
    expect(gh("download").getAttribute("href")).toBe("https://example.com/v2.exe")
    expect(gh("download-meta").textContent).toBe("tool-setup-v2.exe · 5.00 MB")
  })

  it("goes back to the install command when the newest release lacks the file", async () => {
    github([v2()])
    const withFile = { ...v1, assets: [setup("v1")] }
    details({ ...initial, release: withFile, releases: [withFile] })
    expect([gh("install").hidden, gh("download").hidden]).toEqual([true, false])
    await waitFor(() => expect(gh("install").hidden).toBe(false))
    expect(gh("download").hidden).toBe(true)
  })

  it("says so when there is no release, and shows no empty pill", async () => {
    github([])
    details(unreleased)
    await settled()
    expect([gh("tag-group").hidden, gh("none").hidden, gh("releases").hidden]).toEqual([true, false, true])
    noEmptyPills()
  })
})

describe("FeaturedRelease", () => {
  const featured = (data = initial) =>
    render(<FeaturedRelease initial={data} asset="setup" install="docker pull tool"><p>About the tool</p></FeaturedRelease>)

  it("shows the built-in release and its changes, then the newer ones", async () => {
    github([v2([setup("v2")])])
    featured()
    screen.getByText("About the tool")
    screen.getByText("Changes in v1.0.0")
    expect([gh("tag").textContent, gh("date-long").textContent]).toEqual(["v1.0.0", "1 March 2026"])
    expect([gh("install").hidden, gh("download").hidden]).toEqual([false, true])

    await screen.findByText("Changes in v2.0.0")
    within(gh("changelog")).getByText("the second thing")
    expect(within(gh("changelog")).queryByText("the first thing")).toBeNull()
    expect([gh("install").hidden, gh("download").hidden]).toEqual([true, false])
  })

  it("hides the changes when there is no release", async () => {
    github([])
    featured(unreleased)
    await settled()
    expect([gh("tag").hidden, gh("date-long").hidden, gh("changelog").hidden]).toEqual([true, true, true])
  })
})
