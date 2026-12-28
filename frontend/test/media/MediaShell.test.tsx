// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MediaShell, useMedia } from "@/components/media/MediaShell"
import { ApiError } from "@/lib/media/api"
import type { Job } from "@/lib/media/types"
import { options } from "./options"
import { fakeService, refuses, settled } from "./service"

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
const job = (id: string) => ({ id, title: id, state: "ready" }) as Job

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

  it("moves on to the heading when Try again worked and had the focus", async () => {
    service.all = "down"
    open()
    const button = await screen.findByRole("button", { name: "Try again" })
    button.focus()
    fireEvent.click(button)
    await waitFor(() => expect(button.textContent).toBe("Try again"))
    expect(document.activeElement).toBe(button)
    service.all = undefined
    fireEvent.click(button)
    await screen.findByLabelText("Typed")
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  it("leaves the focus alone when it is elsewhere", async () => {
    open()
    const input = await screen.findByLabelText("Typed")
    act(() => media.report(new ApiError("down", "")))
    input.focus()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
    expect(document.activeElement).toBe(input)
  })

  it.each(["focus", "visible"] as const)("tries once more when the page came back during an attempt that failed (%s)", async (how) => {
    // The very first attempt: it hangs, like one from before a phone's sleep.
    const answers: ((r: Response) => void)[] = []
    service.fetch.mockImplementation(() => new Promise(resolve => answers.push(resolve)))
    open()
    expect(answers).toHaveLength(2)
    await comeBack(how)
    await comeBack(how)
    expect(answers).toHaveLength(2)
    await act(async () => answers.splice(0).forEach(answer => answer(new Response("", { status: 503 }))))
    expect(answers).toHaveLength(2)
    // Only once.
    await act(async () => answers.splice(0).forEach(answer => answer(new Response("", { status: 503 }))))
    expect(answers).toHaveLength(0)
    expect(screen.getByRole("alert").textContent).toContain(DOWN)
  })

  it("doesn't try again after an attempt that worked, whoever came back during it", async () => {
    open()
    await comeBack()
    await screen.findByLabelText("Typed")
    expect(service.asked("/jobs")).toBe(1)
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

  it("carries on even when the page is back before the message has been drawn", async () => {
    open()
    await screen.findByLabelText("Typed")
    await act(async () => {
      media.report(new ApiError("down", ""))
      window.dispatchEvent(new Event("focus"))
    })
    expect(service.asked("/jobs")).toBe(2)
    expect(screen.queryByRole("alert")).toBeNull()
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

describe("asking again by itself", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }) })
  afterEach(() => { vi.useRealTimers() })
  const wait = async (ms: number) => {
    await act(() => vi.advanceTimersByTimeAsync(ms))
    await settled()
  }

  it("happens every five seconds while there is no answer, though nothing is being made", async () => {
    service.all = "down"
    open()
    await settled()
    await wait(4999)
    expect(service.asked("/jobs")).toBe(1)
    await wait(1)
    expect(service.asked("/jobs")).toBe(2)
    service.all = undefined
    await wait(5000)
    expect(typed()).toBeTruthy()
    expect(screen.queryByRole("alert")).toBeNull()
    await wait(60_000)
    expect(service.asked("/jobs")).toBe(3)
  })

  it("doesn't happen while signed out or hidden", async () => {
    service.all = "signed-out"
    open()
    await settled()
    await wait(60_000)
    expect(service.asked("/jobs")).toBe(1)
    cleanup()
    service.all = "down"
    open()
    await settled()
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    await wait(60_000)
    expect(service.asked("/jobs")).toBe(2)
  })

  it.each([["sync", 1], ["idents", 3]] as const)("follows a video that is being made only where the list is: %s", async (current, times) => {
    service.replies["GET /jobs"] = { jobs: [{ ...job("a"), state: "drawing" }], cleared: [] }
    render(<MediaShell current={current}><Inside /></MediaShell>)
    await settled()
    await wait(1000)
    await wait(1000)
    expect(service.asked("/jobs")).toBe(times)
  })
})

describe("report", () => {
  it("leaves aborts alone, and throws back what isn't about the connection", async () => {
    open()
    await screen.findByLabelText("Typed")
    act(() => media.report(new DOMException("stopped", "AbortError")))
    const refusal = new ApiError("refused", "Type a name first.", "invalid", "details.name")
    expect(() => media.report(refusal)).toThrow(refusal)
    const bug = new TypeError("x is undefined")
    expect(() => media.report(bug)).toThrow(bug)
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("never puts a lesser message over being signed out", async () => {
    open()
    await screen.findByLabelText("Typed")
    expect(media.signedOut).toBe(false)
    act(() => media.report(new ApiError("down", "")))
    act(() => media.report(new ApiError("signed-out", "")))
    act(() => media.report(new ApiError("down", "")))
    expect(screen.getByRole("alert").textContent).toContain(SIGNED_OUT)
    expect(media.signedOut).toBe(true)
    service.all = "down"
    await comeBack()
    expect(screen.getByRole("alert").textContent).toContain(SIGNED_OUT)
    service.all = undefined
    await comeBack()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(media.signedOut).toBe(false)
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

  it("keeps its own changes over a list that was asked for before them", async () => {
    service.replies["GET /jobs"] = { jobs: [job("a"), job("b")], cleared: [] }
    open()
    await screen.findByLabelText("Typed")
    let answer!: (r: Response) => void
    service.fetch.mockReturnValueOnce(new Promise<Response>(resolve => { answer = resolve }))
    act(() => media.jobs.refresh())
    act(() => media.jobs.add(job("new")))
    service.fetch.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await act(() => media.jobs.remove("a"))
    await act(async () => answer(Response.json({ jobs: [job("a"), job("b"), job("c")], cleared: [] })))
    expect(media.jobs.list.map((j) => j.id)).toEqual(["new", "b", "c"])
    // A list asked for since then is right about both.
    service.replies["GET /jobs"] = { jobs: [job("a")], cleared: [] }
    await act(async () => media.jobs.refresh())
    expect(media.jobs.list.map((j) => j.id)).toEqual(["a"])
  })

  it("knows more from the list than from a late reply to Make video", async () => {
    service.replies["GET /jobs"] = { jobs: [job("a"), job("b")], cleared: [] }
    open()
    await screen.findByLabelText("Typed")
    act(() => media.jobs.add({ ...job("b"), state: "waiting" }))
    expect(media.jobs.list.map((j) => [j.id, j.state])).toEqual([["a", "ready"], ["b", "ready"]])
  })

  it.each(["here", "elsewhere"])("isn't given back by a late reply what was deleted %s", async (where) => {
    service.replies["GET /jobs"] = { jobs: [job("a"), job("b")], cleared: [] }
    service.replies["DELETE /jobs/b"] = () => new Response(null, { status: 204 })
    open()
    await screen.findByLabelText("Typed")
    if (where === "here") await act(() => media.jobs.remove("b"))
    service.replies["GET /jobs"] = { jobs: [job("a")], cleared: [] }
    if (where === "elsewhere") await act(async () => media.jobs.refresh())
    act(() => media.jobs.add(job("b")))
    expect(media.jobs.list.map((j) => j.id)).toEqual(["a"])
  })

  describe("with a set", () => {
    const part = (n: number, change: Partial<Job> = {}) => ({ ...job(`p${n}`), set: { id: "s", count: 3 }, ...change }) as Job
    const ids = () => media.jobs.list.map((j) => j.id)
    const has = (...jobs: Job[]) => { service.replies["GET /jobs"] = { jobs, cleared: [] } }
    const start = async (...jobs: Job[]) => {
      has(...jobs)
      service.replies["DELETE /sets/s"] = service.replies["DELETE /jobs/p1"] = () => new Response(null, { status: 204 })
      open()
      await screen.findByLabelText("Typed")
    }

    it("takes all of it, and all of it off again", async () => {
      await start(job("a"))
      act(() => media.jobs.add(part(1), part(2), part(3)))
      expect(ids()).toEqual(["p1", "p2", "p3", "a"])
      await act(() => media.jobs.removeSet("s"))
      expect(ids()).toEqual(["a"])
    })

    it("keeps that over a list that was asked for before", async () => {
      await start(job("a"), part(3), part(2), part(1))
      let answer!: (r: Response) => void
      service.fetch.mockReturnValueOnce(new Promise<Response>((resolve) => { answer = resolve }))
      act(() => media.jobs.refresh())
      await act(() => media.jobs.removeSet("s"))
      await act(async () => answer(Response.json({ jobs: [job("a"), part(3), part(2), part(1)], cleared: [] })))
      expect(ids()).toEqual(["a"])
    })

    it("counts one that was gone already as deleted, and leaves one that couldn't be", async () => {
      await start(part(1), part(2))
      service.replies["DELETE /sets/s"] = refuses("Not now.", { code: "busy", status: 409 })
      await expect(media.jobs.removeSet("s")).rejects.toMatchObject({ kind: "refused" })
      expect(ids()).toEqual(["p1", "p2"])
      service.replies["DELETE /sets/s"] = refuses("There is none.", { code: "not_found", status: 404 })
      await act(() => media.jobs.removeSet("s"))
      expect(ids()).toEqual([])
    })

    it("isn't given back by a late reply to Make: the set, or a part of it", async () => {
      await start(part(3), part(2), part(1))
      await act(() => media.jobs.remove("p1"))
      act(() => media.jobs.add(part(1), part(2), part(3)))
      expect(ids()).toEqual(["p3", "p2"])
      await act(() => media.jobs.removeSet("s"))
      act(() => media.jobs.add(part(1), part(2), part(3)))
      expect(ids()).toEqual([])
    })

    it("doesn't show a part that was deleted elsewhere before the reply to Make came", async () => {
      await start(part(3), part(2))
      act(() => media.jobs.add(part(1), part(2), part(3)))
      expect(ids()).toEqual(["p3", "p2"])
    })

    it("puts a new part in the place of a failed one, over an older list too", async () => {
      await start(job("a"), part(3), part(2), part(1))
      let answer!: (r: Response) => void
      service.fetch.mockReturnValueOnce(new Promise<Response>((resolve) => { answer = resolve }))
      act(() => media.jobs.refresh())
      act(() => media.jobs.replace("p2", part(2, { id: "new" })))
      expect(ids()).toEqual(["new", "a", "p3", "p1"])
      await act(async () => answer(Response.json({ jobs: [job("a"), part(3), part(2), part(1)], cleared: [] })))
      expect(ids()).toEqual(["new", "a", "p3", "p1"])
    })

    it.each(["here", "elsewhere"])("isn't given back by a late reply to Make again, once deleted %s", async (where) => {
      await start(job("a"), part(2), part(1))
      if (where === "here") await act(() => media.jobs.removeSet("s"))
      has(job("a"))
      if (where === "elsewhere") await act(async () => media.jobs.refresh())
      act(() => media.jobs.replace("p2", part(2, { id: "new" })))
      expect(ids()).toEqual(["a"])
    })

    it("knows more from the list than from a late reply to Make again", async () => {
      await start(part(2, { id: "new" }), part(1))
      act(() => media.jobs.replace("p2", part(2, { id: "new", state: "waiting" })))
      expect(media.jobs.list.map((j) => [j.id, j.state])).toEqual([["new", "ready"], ["p1", "ready"]])
    })
  })

  it("gives the same functions each time, so that effects can depend on them", async () => {
    open()
    await screen.findByLabelText("Typed")
    const { add, replace, remove, removeSet, refresh } = media.jobs
    const { report } = media
    act(() => add(job("a")))
    act(() => report(new ApiError("down", "")))
    await comeBack()
    expect(media.jobs.add).toBe(add)
    expect(media.jobs.replace).toBe(replace)
    expect(media.jobs.remove).toBe(remove)
    expect(media.jobs.removeSet).toBe(removeSet)
    expect(media.jobs.refresh).toBe(refresh)
    expect(media.report).toBe(report)
  })

  it("leaves a job on the list that couldn't be removed, and tells who asked", async () => {
    service.replies["GET /jobs"] = { jobs: [job("a")], cleared: [] }
    service.replies["DELETE /jobs/a"] = refuses("Not now.", { code: "busy", status: 409 })
    open()
    await screen.findByLabelText("Typed")
    await expect(media.jobs.remove("a")).rejects.toMatchObject({ kind: "refused" })
    expect(media.jobs.list).toHaveLength(1)
  })
})
