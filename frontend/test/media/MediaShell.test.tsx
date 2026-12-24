// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MediaShell, useMedia } from "@/components/media/MediaShell"
import { ApiError } from "@/lib/media/api"
import type { Job } from "@/lib/media/types"
import { options } from "./options"
import { fakeService } from "./service"

const DOWN = "The video service isn't answering."
const SIGNED_OUT = "You've been signed out."

let service: ReturnType<typeof fakeService>
beforeEach(() => { service = fakeService() })
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** What the page inside gets from the shell. */
let media: ReturnType<typeof useMedia>
const Inside = () => {
  media = useMedia()
  return <input aria-label="Typed" defaultValue="" />
}
const open = () => render(<MediaShell current="sync"><Inside /></MediaShell>)
const typed = () => screen.getByLabelText<HTMLInputElement>("Typed")
const comeBack = (how: "focus" | "visible" = "focus") =>
  act(async () => { fireEvent(how === "focus" ? window : document, new Event(how === "focus" ? "focus" : "visibilitychange")) })
const job = (id: string) => ({ id, title: id }) as Job

describe("the heading and tabs", () => {
  it("are in the HTML, before any script runs", () => {
    document.body.innerHTML = renderToStaticMarkup(<MediaShell current="clock">inside</MediaShell>)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Media")
    const tabs = within(screen.getByRole("navigation", { name: "Media" })).getAllByRole("link")
    expect(tabs.map((t) => [t.textContent, t.getAttribute("href"), t.getAttribute("aria-current")])).toEqual([
      ["Idents", "/media/idents/", null],
      ["Clock", "/media/clock/", "page"],
      ["Countdown", "/media/countdown/", null],
      ["Sync checks", "/media/sync/", null],
    ])
    expect(screen.getByText("Loading…")).toBeTruthy()
    document.body.innerHTML = ""
  })
})

describe("reaching the service", () => {
  it("says it is loading, then shows what is inside", async () => {
    open()
    expect(screen.getByRole("status").textContent).toBe("Loading…")
    expect(screen.queryByLabelText("Typed")).toBeNull()
    await screen.findByLabelText("Typed")
    expect(screen.queryByText("Loading…")).toBeNull()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(media.options).toEqual(options)
    expect(media.jobs).toMatchObject({ list: [], cleared: [] })
    expect([service.asked("/options"), service.asked("/jobs")]).toEqual([1, 1])
  })

  it("marks the device, so that the menu shows the section", async () => {
    open()
    expect(localStorage.getItem("media.device")).toBeNull()
    await screen.findByLabelText("Typed")
    expect(localStorage.getItem("media.device")).toBe("true")
  })

  it("doesn't mark a device that never got in", async () => {
    service.all = "signed-out"
    open()
    await screen.findByText(SIGNED_OUT)
    expect(localStorage.getItem("media.device")).toBeNull()
  })

  it("says when there is no answer, and tries again when asked", async () => {
    service.all = "down"
    open()
    expect((await screen.findByRole("alert")).textContent).toContain(DOWN)
    expect(screen.queryByText("Loading…")).toBeNull()
    service.all = undefined
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await screen.findByLabelText("Typed")
    expect(screen.queryByText(DOWN)).toBeNull()
  })

  it("says that it is trying, and doesn't try twice at once", async () => {
    service.all = "down"
    open()
    const button = await screen.findByRole("button", { name: "Try again" })
    service.all = "never"
    const before = service.asked("/jobs")
    fireEvent.click(button)
    expect(button.textContent).toBe("Trying again…")
    fireEvent.click(button)
    await comeBack()
    expect(service.asked("/jobs")).toBe(before + 1)
  })

  it("offers a new tab to sign in again, so this one keeps what it holds", async () => {
    service.all = "signed-out"
    open()
    expect((await screen.findByRole("alert")).textContent).toContain(SIGNED_OUT)
    const link = screen.getByRole("link", { name: /^Sign in again/ })
    expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual(["/media/sync/", "_blank"])
  })

  it("shows the service's own words when it refuses", async () => {
    service.fetch.mockImplementation(async () =>
      Response.json({ error: { code: "forbidden", message: "Not for you." } }, { status: 403 }))
    open()
    expect((await screen.findByRole("alert")).textContent).toContain("Not for you.")
  })

  it.each(["focus", "visible"] as const)("carries on by itself when the page is back (%s)", async (how) => {
    service.all = "signed-out"
    open()
    await screen.findByText(SIGNED_OUT)
    service.all = undefined
    await comeBack(how)
    await screen.findByLabelText("Typed")
    expect(screen.queryByText(SIGNED_OUT)).toBeNull()
  })

  it("asks nothing on coming back when all is well, or while hidden", async () => {
    open()
    await screen.findByLabelText("Typed")
    await comeBack()
    expect(service.asked("/jobs")).toBe(1)
    act(() => media.report(new ApiError("down", "")))
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    await comeBack("visible")
    expect(service.asked("/jobs")).toBe(1)
  })
})

describe("once loaded", () => {
  it.each([["down", DOWN], ["signed-out", SIGNED_OUT]] as const)(
    "keeps its contents through %s and back, with the message above them", async (kind, message) => {
      open()
      const input = await screen.findByLabelText<HTMLInputElement>("Typed")
      fireEvent.change(input, { target: { value: "half a title" } })
      const before = media.connection

      act(() => media.report(new ApiError(kind, "")))
      const alert = screen.getByRole("alert")
      expect(alert.textContent).toContain(message)
      expect(alert.compareDocumentPosition(input)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      expect(typed()).toBe(input)

      service.all = kind
      await comeBack()
      expect(screen.getByRole("alert")).toBeTruthy()
      expect(typed()).toBe(input)

      service.all = undefined
      await comeBack()
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
      expect(typed()).toBe(input)
      expect(input.value).toBe("half a title")
      // Tells what is inside to ask again for what it couldn't get.
      expect(media.connection).toBe(before + 1)
      // The settings on screen were picked from these.
      expect(service.asked("/options")).toBe(1)
    })

  it("takes a new job, a fresh list, and a job off it", async () => {
    service.replies["GET /jobs"] = { jobs: [job("a")], cleared: [] }
    open()
    await screen.findByLabelText("Typed")
    act(() => media.jobs.add(job("b")))
    expect(media.jobs.list.map((j) => j.id)).toEqual(["b", "a"])

    service.fetch.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await act(() => media.jobs.remove("a"))
    expect(service.fetch).toHaveBeenLastCalledWith("/media/api/v1/jobs/a", expect.objectContaining({ method: "DELETE" }))
    expect(media.jobs.list.map((j) => j.id)).toEqual(["b"])

    service.replies["GET /jobs"] = { jobs: [job("c")], cleared: [{ title: "a", at: "", reason: "count" }] }
    await act(async () => media.jobs.refresh())
    expect(media.jobs.list.map((j) => j.id)).toEqual(["c"])
    expect(media.jobs.cleared).toHaveLength(1)
  })

  it("leaves a job on the list that couldn't be removed, and tells who asked", async () => {
    service.replies["GET /jobs"] = { jobs: [job("a")], cleared: [] }
    open()
    await screen.findByLabelText("Typed")
    await expect(media.jobs.remove("a")).rejects.toMatchObject({ kind: "refused" })
    expect(media.jobs.list).toHaveLength(1)
  })
})
