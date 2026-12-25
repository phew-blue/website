// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Field, type Problem } from "@/components/media/field"
import { MakeVideo } from "@/components/media/MakeVideo"
import { MediaShell, useMedia } from "@/components/media/MediaShell"
import type { Estimate, FormRequest, JobRequest } from "@/lib/media/types"
import { evs } from "./options"
import { fakeService, refuses, settled } from "./service"

const ident = (name = "Red"): JobRequest => ({ kind: "ident", details: { name, tracks: 8 }, output: evs })
const estimate = (change: Partial<Estimate> = {}): Estimate =>
  ({ bytes: 135e6, seconds: 60, warn: false, fits: true, startAt: null, ...change })
/** Every part of a programme. */
const set = { kind: "clock", details: { seconds: 30, title: "Show" }, output: evs, parts: 3 } satisfies FormRequest
const SIGNED_OUT = "You've been signed out."
const DOWN = "The video service isn't answering."

let service: ReturnType<typeof fakeService>
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  service = fakeService()
  service.replies["POST /estimate"] = estimate()
  service.replies["POST /jobs"] = { id: "1", title: "Red", state: "waiting", request: ident() }
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

let problem: Problem | null
let jobs: ReturnType<typeof useMedia>["jobs"]
const onProblem = vi.fn((p: Problem | null) => { problem = p })
beforeEach(() => { problem = null; onProblem.mockClear() })

function Inside({ request, wrong }: { request: FormRequest; wrong: Problem | null }) {
  ({ jobs } = useMedia())
  return (
    <>
      <Field name="details.name" problem={null}><input aria-label="Name" /></Field>
      <MakeVideo request={request} check={() => wrong} onProblem={onProblem} />
    </>
  )
}
const page = (request: FormRequest, wrong: Problem | null = null) =>
  <MediaShell current="idents"><Inside request={request} wrong={wrong} /></MediaShell>
async function open(request: FormRequest = ident(), wrong: Problem | null = null) {
  const { rerender } = render(page(request, wrong))
  await settled()
  return (next: FormRequest, nextWrong: Problem | null = null) => rerender(page(next, nextWrong))
}
const wait = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms))
  await settled()
}
const button = () => screen.getByRole<HTMLButtonElement>("button", { name: /^(Make video|Make \d+ videos|Sending…)$/ })
/** Marked as off, but not disabled, which would drop the focus. */
const isOff = () => {
  expect(button().disabled).toBe(false)
  return button().getAttribute("aria-disabled") === "true"
}
const make = async () => {
  fireEvent.click(button())
  await settled()
}
const comeBack = async () => {
  fireEvent(window, new Event("focus"))
  await settled()
}

describe("the estimate", () => {
  it("is asked for once the changes have stopped for 400 ms", async () => {
    const change = await open(ident("R"))
    await wait(399)
    change(ident("Re"))
    await wait(399)
    expect(service.sent("/estimate")).toEqual([])
    await wait(1)
    expect(service.sent("/estimate")).toEqual([ident("Re")])
    expect(screen.getByText("About 135 MB. Takes about 1 minute.")).toBeTruthy()
  })

  it("isn't asked for again when nothing changed, nor for what can't be made", async () => {
    const change = await open()
    await wait(400)
    change(ident())
    await wait(400)
    expect(service.sent("/estimate")).toHaveLength(1)
    change(ident(""), { field: "details.name", message: "Type a name first." })
    await wait(400)
    expect(service.sent("/estimate")).toHaveLength(1)
    expect(screen.queryByText(/^About/)).toBeNull()
    expect(screen.queryByText("Working out the size…")).toBeNull()
  })

  it("never shows for other settings than those on screen", async () => {
    const answers: ((e: Estimate) => void)[] = []
    service.replies["POST /estimate"] = () => new Promise<Response>((resolve) => { answers.push((e) => resolve(Response.json(e))) })
    const change = await open(ident("A"))
    await wait(400)
    change(ident("B"))
    await wait(400)
    // The answers come in the wrong order.
    answers[1](estimate({ bytes: 200e6 }))
    await settled()
    answers[0](estimate({ bytes: 100e6 }))
    await settled()
    expect(screen.getByText(/About 200 MB/)).toBeTruthy()
    // Gone at the change itself, not when the next answer is in.
    change(ident("C"))
    expect(screen.queryByText(/^About/)).toBeNull()
    expect(screen.getByText("Working out the size…")).toBeTruthy()
  })

  it.each<[string, Partial<Estimate>, string]>([
    ["a big file", { bytes: 27e9, seconds: 840, warn: true }, "This is a big file: about 27 GB. Takes about 14 minutes."],
    ["when to start", { startAt: "19:20:00" }, "About 135 MB. Takes about 1 minute. Start the video at 19:20:00."],
  ])("says %s", async (_, change, line) => {
    service.replies["POST /estimate"] = estimate(change)
    await open()
    await wait(400)
    expect(screen.getByText(line)).toBeTruthy()
    expect(isOff()).toBe(false)
  })

  it("is for the whole of a set", async () => {
    service.replies["POST /estimate"] = estimate({ bytes: 27e9, seconds: 840, warn: true })
    const change = await open(set)
    await wait(400)
    expect(service.sent("/estimate")).toEqual([set])
    expect(screen.getByText("These files are big: about 27 GB. Takes about 14 minutes.")).toBeTruthy()
    service.replies["POST /estimate"] = estimate({ fits: false })
    change({ ...set, parts: 20 })
    await wait(400)
    expect(screen.getByRole("alert").textContent).toBe("There isn't room for these files.")
    expect(isOff()).toBe(true)
  })

  it("holds the button back while there is no room", async () => {
    service.replies["POST /estimate"] = estimate({ fits: false })
    const change = await open()
    button().focus()
    await wait(400)
    expect(screen.getByRole("alert").textContent).toBe("There isn't room for this file.")
    expect(isOff()).toBe(true)
    // It had the focus when the answer came, and keeps it.
    expect(document.activeElement).toBe(button())
    await make()
    expect(service.sent("/jobs")).toEqual([])
    change(ident("Smaller"))
    expect(isOff()).toBe(false)
    await make()
    expect(service.sent("/jobs")).toHaveLength(1)
  })

  it("is asked for again after a video is deleted, here or elsewhere", async () => {
    const other = { id: "a", title: "Old", state: "ready" }
    service.replies["GET /jobs"] = { jobs: [other, { ...other, id: "b" }], cleared: [] }
    service.replies["DELETE /jobs/a"] = () => new Response(null, { status: 204 })
    service.replies["POST /estimate"] = estimate({ fits: false })
    await open()
    await wait(400)
    await act(() => jobs.remove("a"))
    // Until there is an answer, there still isn't room.
    expect(isOff()).toBe(true)
    service.replies["POST /estimate"] = estimate()
    await wait(400)
    expect(screen.getByText(/^About 135 MB/)).toBeTruthy()
    expect(isOff()).toBe(false)

    service.replies["GET /jobs"] = { jobs: [], cleared: [] }
    act(() => jobs.refresh())
    await settled()
    await wait(400)
    expect(service.sent("/estimate")).toHaveLength(3)
  })

  it("takes back that there was no room once a video is deleted", async () => {
    service.replies["GET /jobs"] = { jobs: [{ id: "a", title: "Old", state: "ready" }], cleared: [] }
    service.replies["DELETE /jobs/a"] = () => new Response(null, { status: 204 })
    service.replies["POST /jobs"] = refuses("Delete some first.", { code: "no_space", status: 507 })
    await open()
    await make()
    expect(screen.getByText("Delete some first.")).toBeTruthy()
    await act(() => jobs.remove("a"))
    expect(screen.queryByText("Delete some first.")).toBeNull()
  })

  it("shows why the service won't give one", async () => {
    service.replies["POST /estimate"] = refuses("That codec doesn't come in that size.", { field: "output.codec" })
    await open()
    await wait(400)
    expect(screen.getByText("That codec doesn't come in that size.")).toBeTruthy()
    // Nobody asked for the video yet, so the focus stays put.
    expect(onProblem).not.toHaveBeenCalled()
  })

  it("tells the page about a lost login, and is asked for again after signing in", async () => {
    await open()
    service.all = "signed-out"
    await wait(400)
    expect(screen.getByText(SIGNED_OUT)).toBeTruthy()
    expect(screen.getByText("Sign in again at the top of the page to make this.")).toBeTruthy()
    service.all = undefined
    await comeBack()
    await wait(400)
    expect(screen.getByText("About 135 MB. Takes about 1 minute.")).toBeTruthy()
  })
})

describe("making a set", () => {
  const jobs3 = (state: string) => [1, 2, 3].map((n) => (
    { id: `p${n}`, title: "Show", state, set: { id: "s", count: 3 }, request: { kind: "clock", details: { title: "Show", part: `${n} of 3` }, output: evs } }))

  it("sends one request for a double tap, and has every part on the list", async () => {
    service.replies["POST /sets"] = { id: "s", jobs: jobs3("waiting") }
    const change = await open()
    expect(button().textContent).toBe("Make video")
    change(set)
    expect(button().textContent).toBe("Make 3 videos")
    await make()
    await make()
    expect([service.sent("/sets"), service.sent("/jobs")]).toEqual([[set], []])
    expect(jobs.list.map((j) => j.id)).toEqual(["p1", "p2", "p3"])
    expect(screen.getByText("Making “Show”.")).toBeTruthy()
    // As long as there is any of it to make.
    const [first, ...rest] = jobs3("ready")
    service.replies["GET /jobs"] = { jobs: [{ ...first, state: "drawing" }, ...rest], cleared: [] }
    await wait(1000)
    expect(screen.getByText("Making “Show”.")).toBeTruthy()
    service.replies["GET /jobs"] = { jobs: jobs3("ready"), cleared: [] }
    await wait(1000)
    expect(screen.queryByText("Making “Show”.")).toBeNull()
  })

  it("shows why it was refused", async () => {
    service.replies["POST /sets"] = refuses("Six videos are already waiting.", { code: "queue_full", status: 429 })
    await open(set)
    await make()
    expect(screen.getByRole("alert").textContent).toBe("Six videos are already waiting.")
    expect(jobs.list).toEqual([])
  })
})

describe("making it", () => {
  it("sends what is on screen, puts the job on the list and says so", async () => {
    const change = await open(ident("A"))
    change(ident("Red"))
    await make()
    expect(service.sent("/jobs")).toEqual([ident("Red")])
    expect(jobs.list.map((j) => j.id)).toEqual(["1"])
    expect(screen.getByText("Making “Red”.").closest("[role=status]")).toBeTruthy()
    change(ident("Blue"))
    expect(screen.queryByText("Making “Red”.")).toBeNull()
  })

  it.each(["ready", "failed", "gone"])("stops saying so once that video is %s", async (end) => {
    const waiting = { id: "1", title: "Red", state: "waiting", request: ident() }
    await open()
    await make()
    service.replies["GET /jobs"] = { jobs: [{ ...waiting, state: "drawing" }], cleared: [] }
    await wait(1000)
    expect(screen.getByText("Making “Red”.")).toBeTruthy()
    service.replies["GET /jobs"] = { jobs: end === "gone" ? [] : [{ ...waiting, state: end }], cleared: [] }
    await wait(1000)
    expect(screen.queryByText("Making “Red”.")).toBeNull()
  })

  it("makes one video of two quick taps, and is off until the answer", async () => {
    let answer!: (r: Response) => void
    service.replies["POST /jobs"] = () => new Promise<Response>((resolve) => { answer = resolve })
    await open()
    button().focus()
    act(() => { button().click(); button().click() })
    // Marked as off, but it keeps the focus.
    expect([button().getAttribute("aria-disabled"), button().disabled]).toEqual(["true", false])
    expect(document.activeElement).toBe(button())
    await settled()
    await make()
    expect(service.sent("/jobs")).toHaveLength(1)
    answer(Response.json({ id: "1", title: "Red", state: "waiting", request: ident() }))
    await settled()
    expect(button().getAttribute("aria-disabled")).toBeNull()
  })

  it("makes one video of a double tap with an immediate answer, and another when asked a second later", async () => {
    await open()
    await make()
    await wait(300)
    await make()
    await wait(699)
    await make()
    expect(service.sent("/jobs")).toHaveLength(1)
    await wait(1)
    await make()
    expect(service.sent("/jobs")).toHaveLength(2)
  })

  it("can be pressed again at once after a refusal", async () => {
    service.replies["POST /jobs"] = refuses("Six videos are already waiting.", { code: "queue_full", status: 429 })
    await open()
    await make()
    await make()
    expect(service.sent("/jobs")).toHaveLength(2)
  })

  it("says that it is made in a place that was there before, so that it is heard", async () => {
    await open()
    const place = button().parentElement!.querySelector("[role=status]")!
    expect(place.textContent).toBe("")
    expect(place.className).not.toContain("hidden")
    await make()
    expect(place.textContent).toBe("Making “Red”.")
  })

  it("sends nothing with a problem, but goes to its field", async () => {
    const wrong = { field: "details.name", message: "Type a name first." }
    await open(ident(""), wrong)
    await make()
    expect(service.sent("/jobs")).toEqual([])
    expect(problem).toEqual(wrong)
    expect(document.activeElement).toBe(screen.getByLabelText("Name"))
  })

  it("goes to the field that the service refuses", async () => {
    service.replies["POST /jobs"] = refuses("Not that name.", { field: "details.name" })
    await open()
    await make()
    expect(problem).toEqual({ field: "details.name", message: "Not that name." })
    expect(document.activeElement).toBe(screen.getByLabelText("Name"))
    expect(screen.queryByText("Not that name.")).toBeNull()
    expect(jobs.list).toEqual([])
  })

  it.each([
    ["a full queue", refuses("Six videos are already waiting.", { code: "queue_full", status: 429 }), "Six videos are already waiting."],
    ["no room", refuses("Delete some first.", { code: "no_space", status: 507 }), "Delete some first."],
    ["a field that isn't on the page", refuses("Unknown.", { field: "details.other" }), "Unknown."],
  ])("shows the service's message for %s by the button", async (_, reply, message) => {
    service.replies["POST /jobs"] = reply
    const change = await open()
    await make()
    expect(screen.getByRole("alert").textContent).toBe(message)
    expect(problem).toBeNull()
    expect(isOff()).toBe(false)
    change(ident("Other"))
    expect(screen.queryByText(message)).toBeNull()
  })

  it("doesn't pull the focus away for a refusal of what has since changed", async () => {
    let answer!: (r: Response) => void
    service.replies["POST /jobs"] = () => new Promise<Response>((resolve) => { answer = resolve })
    const change = await open()
    await make()
    change(ident("Blue"))
    onProblem.mockClear()
    answer(refuses("Not that name.", { field: "details.name" })())
    await settled()
    expect(onProblem).not.toHaveBeenCalled()
    expect(screen.getByRole("alert").textContent).toBe("Not that name.")
  })

  it("sends nothing by itself after signing in again, but works", async () => {
    await open()
    service.all = "signed-out"
    await make()
    expect(screen.getByText(SIGNED_OUT)).toBeTruthy()
    expect(service.sent("/jobs")).toHaveLength(1)
    service.all = undefined
    await comeBack()
    await wait(60_000)
    expect(screen.queryByText(SIGNED_OUT)).toBeNull()
    expect(service.sent("/jobs")).toHaveLength(1)
    await make()
    expect(service.sent("/jobs")).toHaveLength(2)
    expect(jobs.list).toHaveLength(1)
  })

  it("finds a video that was made though its reply was lost, with nothing else on the list", async () => {
    await open()
    service.replies["POST /jobs"] = "down"
    await make()
    expect(jobs.list).toEqual([])
    service.replies["GET /jobs"] = { jobs: [{ id: "1", title: "Red", state: "waiting", request: ident() }], cleared: [] }
    await wait(5000)
    expect(jobs.list.map((j) => j.id)).toEqual(["1"])
    expect(screen.queryByText(DOWN)).toBeNull()
  })

  it("doesn't say that there is no answer once there is one again", async () => {
    await open()
    service.all = "down"
    await wait(400)
    expect(screen.getAllByText(DOWN)).toHaveLength(2)
    service.all = undefined
    await comeBack()
    expect(screen.queryByText(DOWN)).toBeNull()
    expect(screen.getByText("Working out the size…")).toBeTruthy()
  })

  it("says by the button as well that there was no answer", async () => {
    await open()
    service.replies["POST /jobs"] = service.replies["POST /estimate"] = "down"
    await wait(400)
    await make()
    // Above the page, and by the button only once.
    expect(screen.getAllByText(DOWN)).toHaveLength(2)
  })
})
