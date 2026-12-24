// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MediaShell } from "@/components/media/MediaShell"
import { SyncChecks } from "@/components/media/SyncChecks"
import type { Library } from "@/lib/media/types"
import { fakeService } from "./service"

const file = (machine: string, format: string, name: string, bytes: number) =>
  ({ machine, format, name, bytes, url: `/media/api/v1/library/${name}` })
const library: Library = {
  groups: [
    {
      id: "ring",
      title: "Ring",
      preview: "/media/api/v1/library/ring/preview",
      files: [
        file("EVS", "1080i50, DNxHD 185", "ring-a.mxf", 483_852_845),
        file("Phone", "1080p50, H.264", "ring-b.mp4", 9_600_000),
      ],
    },
    { id: "flash", title: "Flash", preview: "/media/api/v1/library/flash/preview", files: [file("EVS", "1080i50, XDCAM", "flash.mxf", 2_100_000_000)] },
  ],
}

let service: ReturnType<typeof fakeService>
beforeEach(() => {
  service = fakeService()
  service.replies["GET /library"] = library
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})
const open = () => render(<MediaShell current="sync"><SyncChecks /></MediaShell>)

describe("the sync checks", () => {
  it("has a group for each pattern, with its preview and its files", async () => {
    const { container } = open()
    const ring = within(await screen.findByRole("region", { name: "Ring" }))
    expect(screen.getAllByRole("region").map((r) => within(r).getByRole("heading", { level: 2 }).textContent)).toEqual(["Ring", "Flash"])

    const video = container.querySelector("video")!
    expect(video.getAttribute("src")).toBe("/media/api/v1/library/ring/preview")
    expect([video.controls, video.hasAttribute("playsinline"), video.getAttribute("preload")]).toEqual([true, true, "metadata"])
    expect(video.getAttribute("aria-label")).toBe("Ring")

    const rows = ring.getAllByRole("listitem")
    expect(rows[0].textContent).toContain("EVS · 1080i50, DNxHD 185 · 484 MB")
    expect(rows[1].textContent).toContain("Phone · 1080p50, H.264 · 9.6 MB")
    // A plain link, with a name that tells it from the others.
    const link = ring.getByRole("link", { name: "Download EVS, 1080i50, DNxHD 185" })
    expect([link.textContent, link.getAttribute("href")]).toEqual(["Download", "/media/api/v1/library/ring-a.mxf"])
  })

  it("says that the files are untried", async () => {
    open()
    await screen.findByRole("region", { name: "Ring" })
    expect(screen.getByText("These files haven't been tried on a real EVS or HyperDeck yet.")).toBeTruthy()
  })

  it("says when there are none", async () => {
    service.replies["GET /library"] = { groups: [] }
    open()
    expect(await screen.findByText("There are no sync checks yet.")).toBeTruthy()
    expect(screen.queryByText(/haven't been tried/)).toBeNull()
  })

  it("says that it is loading", async () => {
    service.replies["GET /library"] = "never"
    open()
    await waitFor(() => expect(service.asked("/library")).toBe(1))
    expect(screen.getByRole("status").textContent).toBe("Loading…")
  })

  it("loads by itself once the service is back", async () => {
    service.replies["GET /library"] = "down"
    open()
    expect((await screen.findByRole("alert")).textContent).toContain("The video service isn't answering.")
    // One message is enough.
    expect(screen.queryByText("Loading…")).toBeNull()
    service.replies["GET /library"] = library
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })) })
    expect(await screen.findByRole("region", { name: "Ring" })).toBeTruthy()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("keeps the checks on screen, and doesn't ask for them again, when the login runs out", async () => {
    const { container } = open()
    await screen.findByRole("region", { name: "Ring" })
    const video = container.querySelector("video")
    service.all = "signed-out"
    await act(async () => { fireEvent(window, new Event("focus")) })
    expect(container.querySelector("video")).toBe(video)
    expect(service.asked("/library")).toBe(1)
  })
})
