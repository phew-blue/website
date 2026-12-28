// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { JobList } from "@/components/media/JobList"
import { MediaShell } from "@/components/media/MediaShell"
import type { Cleared, Job, JobState } from "@/lib/media/types"
import { evs } from "./options"
import { fakeService, refuses, settled } from "./service"

const SIGNED_OUT = "You've been signed out."
const DOWN = "The video service isn't answering."

/** A job as the service gives it. Its id is its title, unless told otherwise. */
function job(title: string, state: JobState, change: Partial<Job> = {}): Job {
  const id = change.id ?? title
  const ready = state === "ready"
  return {
    id, title, state,
    kind: "ident",
    summary: "1080 50i, XDCAM HD422, 8 tracks",
    lane: "short",
    position: 0,
    progress: ["drawing", "writing", "preview"].includes(state) ? 0.42 : null,
    createdAt: "2026-12-24T12:00:00Z",
    finishedAt: ready || state === "failed" ? "2026-12-24T12:01:00Z" : null,
    estimate: { bytes: 200e6, seconds: 60 },
    startAt: null,
    file: ready ? { name: `${id}.mxf`, bytes: 135e6, url: `/media/api/v1/jobs/${id}/file` } : null,
    preview: ready ? `/media/api/v1/jobs/${id}/preview` : null,
    error: state === "failed" ? { code: "failed", message: "The disk was full." } : null,
    set: null,
    request: { kind: "ident", details: { name: title, tracks: 8 }, output: evs },
    ...change,
  }
}

let service: ReturnType<typeof fakeService>
let played: string[]
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] })
  service = fakeService()
  service.replies["GET /me"] = { user: "sam" }
  played = []
  vi.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) { played.push(this.src) })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** What the service has from now on. */
const has = (jobs: Job[], cleared: Cleared[] = []) => { service.replies["GET /jobs"] = { jobs, cleared } }
async function open(jobs: Job[] = [], cleared: Cleared[] = []) {
  has(jobs, cleared)
  render(<MediaShell current="idents"><input aria-label="Typed" /><JobList /></MediaShell>)
  await settled()
}
const wait = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms))
  await settled()
}
const show = async (visible: boolean) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(visible ? "visible" : "hidden")
  fireEvent(document, new Event("visibilitychange"))
  await settled()
}
const comeBack = async () => {
  fireEvent(window, new Event("focus"))
  await settled()
}
const asked = () => service.asked("/jobs")
const removed = () => service.fetch.mock.calls.filter(([, init]) => init?.method === "DELETE").map(([url]) => url.split("/").at(-1))
const canRemove = (...ids: string[]) => ids.forEach((id) => { service.replies[`DELETE /jobs/${id}`] = () => new Response(null, { status: 204 }) })

const heading = () => screen.getByRole("heading", { name: "Your videos" })
const list = () => within(screen.getByRole("region", { name: "Your videos" }))
const rows = () => list().queryAllByRole("listitem")
const titles = () => rows().map((r) => r.querySelector("p")!.textContent)
const row = (title: string) => within(rows().find((r) => r.querySelector("p")!.textContent === title)!)
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name })
const press = async (name: string) => {
  fireEvent.click(button(name))
  await settled()
}
const question = () => screen.queryByRole("dialog")
const answer = async (name: string) => {
  fireEvent.click(within(question()!).getByRole("button", { name }))
  await settled()
}
const bar = (title: string) => row(title).getByRole("progressbar").getAttribute("aria-valuenow")
const news = () => list().getAllByRole("status")[0].textContent

describe("the list", () => {
  it("says when it is empty", async () => {
    await open()
    expect(heading().tagName).toBe("H2")
    expect(list().getByText("Nothing here yet.")).toBeTruthy()
  })

  it("has every kind, in the order of the service", async () => {
    await open([
      job("Kick-off", "ready", { kind: "countdown", summary: "1080 50i, XDCAM HD422, bar, 5:00", startAt: "19:20:00" }),
      job("Show", "ready", { kind: "clock", summary: "1080 50i, XDCAM HD422, 30 seconds" }),
      job("Red", "ready"),
    ])
    expect(titles()).toEqual(["Kick-off", "Show", "Red"])
    expect(row("Kick-off").getByText("1080 50i, XDCAM HD422, bar, 5:00")).toBeTruthy()
    expect(row("Kick-off").getByText("Start at 19:20:00")).toBeTruthy()
    expect(row("Red").queryByText(/^Start at/)).toBeNull()
  })

  it.each<[string, Job, string]>([
    ["waiting", job("Red", "waiting", { position: 2 }), "Waiting, 2 ahead"],
    ["next, behind the one that is being made", job("Red", "waiting", { position: 1 }), "Next up"],
    ["next, with nothing being made", job("Red", "waiting"), "Next up"],
    ["sound", job("Red", "sound"), "Making the sound"],
    ["sound, track by track", job("Red", "sound", { progress: 0.42 }), "Making the sound"],
    ["drawing", job("Red", "drawing"), "Drawing"],
    ["writing", job("Red", "writing"), "Writing the file"],
    ["preview", job("Red", "preview"), "Making the preview"],
    ["ready", job("Red", "ready"), "135 MB"],
    ["failed", job("Red", "failed"), "The disk was full."],
  ])("says how far it is: %s", async (_, one, line) => {
    await open([one])
    expect(row("Red").getByText(line)).toBeTruthy()
    const counts = one.progress !== null
    expect(row("Red").queryByRole("progressbar", { name: `Red: ${line}` }) !== null).toBe(counts)
    if (counts) expect(bar("Red")).toBe("42")
  })

  it.each<[JobState, string[]]>([
    ["waiting", ["Cancel Red"]],
    ["drawing", ["Cancel Red"]],
    ["ready", ["Play Red", "Download Red", "Delete Red"]],
    ["failed", ["Make again: Red", "Delete Red"]],
  ])("offers what can be done: %s", async (state, names) => {
    await open([job("Red", state)])
    const controls = [...rows()[0].querySelectorAll("button, a")]
    expect(controls.map((c) => c.getAttribute("aria-label"))).toEqual(names)
  })

  it("downloads by a plain link", async () => {
    await open([job("Red", "ready")])
    expect(screen.getByRole("link", { name: "Download Red" }).getAttribute("href")).toBe("/media/api/v1/jobs/Red/file")
  })
})

describe("keeping up", () => {
  it("asks every second while something is being made, and then stops", async () => {
    await open([job("Red", "drawing", { progress: 0.1 })])
    expect(asked()).toBe(1)
    await wait(999)
    expect(asked()).toBe(1)
    has([job("Red", "drawing", { progress: 0.5 })])
    await wait(1)
    expect(asked()).toBe(2)
    expect(bar("Red")).toBe("50")
    has([job("Red", "ready")])
    await wait(1000)
    expect(row("Red").getByText("135 MB")).toBeTruthy()
    await wait(60_000)
    expect(asked()).toBe(3)
  })

  it("doesn't ask while the page is hidden, and does at once when it is back", async () => {
    await open([job("Red", "drawing")])
    await show(false)
    await wait(60_000)
    expect(asked()).toBe(1)
    has([job("Red", "ready")])
    await show(true)
    expect(asked()).toBe(2)
    expect(row("Red").getByText("135 MB")).toBeTruthy()
  })

  it("finds what was made in another tab, even with nothing going on here", async () => {
    await open([job("Red", "ready")])
    await show(false)
    has([job("Blue", "sound"), job("Red", "ready")])
    await show(true)
    expect(titles()).toEqual(["Blue", "Red"])
    await wait(1000)
    expect(asked()).toBe(3)
  })

  it("never asks twice at once", async () => {
    await open([job("Red", "drawing")])
    let reply!: (r: Response) => void
    service.replies["GET /jobs"] = () => new Promise<Response>((resolve) => { reply = resolve })
    await wait(1000)
    expect(asked()).toBe(2)
    await wait(10_000)
    await show(false)
    await show(true)
    expect(asked()).toBe(2)
    reply(Response.json({ jobs: [job("Red", "drawing")], cleared: [] }))
    await settled()
    await wait(1000)
    expect(asked()).toBe(3)
  })

  it("keeps the list when the service stops, asks every five seconds, and carries on", async () => {
    await open([job("Red", "drawing")])
    service.all = "down"
    await wait(1000)
    expect(screen.getByRole("alert").textContent).toContain(DOWN)
    expect(row("Red").getByText("Drawing")).toBeTruthy()
    await wait(4999)
    expect(asked()).toBe(2)
    await wait(1)
    expect(asked()).toBe(3)
    // Nobody pressed it.
    expect(button("Try again")).toBeTruthy()
    service.all = undefined
    has([job("Red", "writing")])
    await wait(5000)
    expect(screen.queryByRole("alert")).toBeNull()
    expect(row("Red").getByText("Writing the file")).toBeTruthy()
    const before = asked()
    await wait(1000)
    expect(asked()).toBe(before + 1)
  })

  it("keeps the list when signed out, asks nothing, and carries on after signing in", async () => {
    await open([job("Red", "drawing")])
    service.all = "signed-out"
    await wait(1000)
    expect(screen.getByRole("alert").textContent).toContain(SIGNED_OUT)
    expect(row("Red").getByText("Drawing")).toBeTruthy()
    const before = asked()
    await wait(60_000)
    expect(asked()).toBe(before)
    service.all = undefined
    await comeBack()
    expect(screen.queryByText(SIGNED_OUT)).toBeNull()
    await wait(1000)
    expect(asked()).toBe(before + 2)
  })

  it("isn't fooled by an answer from just before the login ran out", async () => {
    await open([job("Red", "drawing"), job("Blue", "waiting")])
    let reply!: (r: Response) => void
    service.replies["GET /jobs"] = () => new Promise<Response>((resolve) => { reply = resolve })
    await wait(1000)
    service.all = "signed-out"
    await press("Cancel Blue")
    expect(screen.getByText(SIGNED_OUT)).toBeTruthy()
    reply(Response.json({ jobs: [job("Red", "drawing")], cleared: [] }))
    await settled()
    expect(screen.getByText(SIGNED_OUT)).toBeTruthy()
  })

  it("never lets a bar run backwards within a state", async () => {
    await open([job("Red", "drawing", { progress: 0.6 })])
    has([job("Red", "drawing", { progress: 0.4 })])
    await wait(1000)
    expect(bar("Red")).toBe("60")
    has([job("Red", "writing", { progress: 0.1 })])
    await wait(1000)
    expect(bar("Red")).toBe("10")
  })

  it("leaves the focus where it is, also on a button that gets another name", async () => {
    await open([job("Red", "drawing")])
    const cancel = button("Cancel Red")
    cancel.focus()
    has([job("Red", "ready")])
    await wait(1000)
    expect(document.activeElement).toBe(button("Delete Red"))
    expect(document.activeElement).toBe(cancel)
  })

  it("moves the focus to the heading when what had it is gone, and only then", async () => {
    await open([job("Red", "drawing"), job("Blue", "ready")])
    button("Delete Blue").focus()
    has([job("Red", "drawing")])
    await wait(1000)
    expect(document.activeElement).toBe(heading())
    screen.getByLabelText("Typed").focus()
    has([])
    await wait(1000)
    expect(document.activeElement).toBe(screen.getByLabelText("Typed"))
  })
})

describe("what a screen reader hears", () => {
  it("is which video finished or failed, once, and nothing of the way there", async () => {
    const [red, blue, old] = [job("Red", "drawing"), job("Blue", "waiting"), job("Old", "ready")]
    await open([blue, red, old])
    expect(news()).toBe("")
    has([blue, job("Red", "drawing", { progress: 0.9 }), old])
    await wait(1000)
    expect(news()).toBe("")
    has([blue, job("Red", "ready"), old])
    await wait(1000)
    expect(news()).toBe("“Red” is ready.")
    const said = list().getAllByRole("status")[0].firstChild
    await wait(1000)
    // Not put there again, or it would be read again.
    expect(list().getAllByRole("status")[0].firstChild).toBe(said)
    has([job("Blue", "failed"), job("Red", "ready"), old])
    await wait(1000)
    expect(news()).toBe("“Blue” failed.")
  })

  it("is new for a second video of the same name", async () => {
    await open([job("Red", "waiting", { id: "2" }), job("Red", "drawing", { id: "1" })])
    has([job("Red", "waiting", { id: "2" }), job("Red", "ready", { id: "1" })])
    await wait(1000)
    const first = list().getAllByRole("status")[0].firstChild
    has([job("Red", "ready", { id: "2" }), job("Red", "ready", { id: "1" })])
    await wait(1000)
    expect(news()).toBe("“Red” is ready.")
    expect(list().getAllByRole("status")[0].firstChild).not.toBe(first)
  })
})

describe("the preview", () => {
  const video = () => document.querySelector("video")
  const LONG = "The preview is the first and last 20 seconds"

  it("opens in place and plays inside the press, one at a time", async () => {
    await open([job("Red", "ready"), job("Blue", "ready")])
    expect(video()).toBeNull()
    // Not fireEvent, whose act would let effects run first.
    act(() => {
      button("Play Red").click()
      expect(played).toHaveLength(1)
    })
    expect(played[0]).toContain("/media/api/v1/jobs/Red/preview")
    expect(row("Red").getByLabelText("Preview of Red")).toBe(video())
    expect([video()!.controls, video()!.hasAttribute("playsinline")]).toEqual([true, true])
    await press("Play Blue")
    expect(document.querySelectorAll("video")).toHaveLength(1)
    expect(row("Blue").getByLabelText("Preview of Blue")).toBeTruthy()
    await press("Close Blue")
    expect(video()).toBeNull()
    expect(button("Play Blue")).toBeTruthy()
  })

  it("says when it isn't the whole of a long one", async () => {
    await open([job("Long", "ready", { lane: "long" }), job("Red", "ready")])
    await press("Play Long")
    expect(row("Long").getByText(LONG)).toBeTruthy()
    await press("Play Red")
    expect(screen.queryByText(LONG)).toBeNull()
  })

  it("stays open while the list changes around it", async () => {
    await open([job("Blue", "drawing"), job("Red", "ready")])
    await press("Play Red")
    const playing = video()
    has([job("Green", "waiting"), job("Blue", "ready"), job("Red", "ready")])
    await wait(1000)
    expect(titles()).toEqual(["Green", "Blue", "Red"])
    expect(video()).toBe(playing)
    service.all = "signed-out"
    await wait(1000)
    expect(video()).toBe(playing)
  })

  it("says when it didn't load, and finds out about a lost login", async () => {
    await open([job("Red", "ready")])
    await press("Play Red")
    service.replies["GET /me"] = "signed-out"
    fireEvent.error(video()!)
    await settled()
    expect(row("Red").getByRole("alert").textContent).toBe("The preview didn't load.")
    expect(screen.getByText(SIGNED_OUT)).toBeTruthy()
    await comeBack()
    expect(video()).toBeTruthy()
  })
})

describe("a preview that fails", () => {
  it("leaves the focus at the row's Close button", async () => {
    await open([job("Blue", "ready"), job("Red", "ready")])
    await press("Play Red")
    const video = document.querySelector("video")!
    video.tabIndex = 0
    video.focus()
    fireEvent.error(video)
    await settled()
    expect(document.activeElement).toBe(button("Close Red"))
  })

  it("leaves it alone when it is elsewhere", async () => {
    await open([job("Red", "ready")])
    await press("Play Red")
    screen.getByLabelText("Typed").focus()
    fireEvent.error(document.querySelector("video")!)
    await settled()
    expect(document.activeElement).toBe(screen.getByLabelText("Typed"))
  })
})

describe("cancelling and deleting", () => {
  it("takes a waiting one out at once", async () => {
    canRemove("Red")
    await open([job("Red", "waiting"), job("Blue", "ready")])
    button("Cancel Red").focus()
    await press("Cancel Red")
    expect(question()).toBeNull()
    expect(removed()).toEqual(["Red"])
    expect(titles()).toEqual(["Blue"])
    expect(document.activeElement).toBe(heading())
  })

  it("takes only one out for a double tap, though the next moves up under the finger", async () => {
    canRemove("Red", "Blue")
    await open([job("Red", "waiting"), job("Blue", "waiting")])
    await press("Cancel Red")
    await wait(499)
    await press("Cancel Blue")
    expect(removed()).toEqual(["Red"])
    await wait(1)
    await press("Cancel Blue")
    expect(removed()).toEqual(["Red", "Blue"])
  })

  it("takes no other out for a double tap on Delete in the question", async () => {
    canRemove("Red", "Blue")
    await open([job("Red", "ready"), job("Blue", "waiting")])
    await press("Delete Red")
    await wait(500)
    await answer("Delete")
    await wait(499)
    await press("Cancel Blue")
    expect(removed()).toEqual(["Red"])
    await wait(1)
    await press("Cancel Blue")
    expect(removed()).toEqual(["Red", "Blue"])
  })

  it("holds back only the row it is about, which shows it", async () => {
    await open([job("Red", "waiting"), job("Blue", "waiting"), job("Old", "failed")])
    service.replies["DELETE /jobs/Red"] = "never"
    canRemove("Blue")
    button("Cancel Red").focus()
    await press("Cancel Red")
    await press("Cancel Red")
    expect(removed()).toEqual(["Red"])
    expect([button("Cancel Red").getAttribute("aria-disabled"), button("Cancel Red").disabled]).toEqual(["true", false])
    expect(document.activeElement).toBe(button("Cancel Red"))
    expect(button("Cancel Blue").getAttribute("aria-disabled")).toBeNull()
    // Nor can it ask to stop what is being cancelled already.
    has([job("Red", "drawing"), job("Blue", "waiting"), job("Old", "failed")])
    await wait(1000)
    await press("Cancel Red")
    expect(question()).toBeNull()
    await press("Cancel Blue")
    expect(removed()).toEqual(["Red", "Blue"])

    service.replies["POST /jobs"] = "never"
    await wait(500)
    await press("Make again: Old")
    expect(["Make again: Old", "Delete Old"].map((n) => button(n).getAttribute("aria-disabled"))).toEqual(["true", "true"])
  })

  it.each<[string, JobState, string, string, string, string]>([
    ["stopping one that is being made", "drawing", "Cancel Red", "Stop making “Red”?", "Carry on", "Stop"],
    ["deleting one that is ready", "ready", "Delete Red", "Delete “Red”?", "Cancel", "Delete"],
    ["deleting one that failed", "failed", "Delete Red", "Delete “Red”?", "Cancel", "Delete"],
  ])("asks before %s", async (_, state, name, title, no, yes) => {
    canRemove("Red")
    await open([job("Red", state)])
    button(name).focus()
    await press(name)
    expect(within(question()!).getByRole("heading").textContent).toBe(title)
    await wait(1000)
    await answer(no)
    expect(question()).toBeNull()
    await wait(0)
    expect(document.activeElement).toBe(button(name))
    expect(removed()).toEqual([])

    await press(name)
    await wait(1000)
    await answer(yes)
    expect(removed()).toEqual(["Red"])
    expect(question()).toBeNull()
    expect(list().getByText("Nothing here yet.")).toBeTruthy()
    await wait(0)
    expect(document.activeElement).toBe(heading())
  })

  it("isn't answered by the second tap of the one that asked", async () => {
    canRemove("Red")
    await open([job("Red", "ready")])
    await press("Delete Red")
    await wait(499)
    await answer("Delete")
    expect(removed()).toEqual([])
    expect(titles()).toEqual(["Red"])
    await press("Delete Red")
    await wait(500)
    await answer("Delete")
    expect(removed()).toEqual(["Red"])
  })

  it("doesn't delete a video that was finished while it asked whether to stop", async () => {
    await open([job("Red", "drawing")])
    await press("Cancel Red")
    has([job("Red", "ready")])
    await wait(1000)
    expect(question()).toBeNull()
    expect(button("Delete Red")).toBeTruthy()
  })

  it("isn't undone by an answer that started before it", async () => {
    canRemove("Red")
    await open([job("Red", "waiting"), job("Blue", "drawing")])
    let reply!: (r: Response) => void
    service.replies["GET /jobs"] = () => new Promise<Response>((resolve) => { reply = resolve })
    await wait(1000)
    await press("Cancel Red")
    reply(Response.json({ jobs: [job("Red", "waiting"), job("Blue", "drawing")], cleared: [] }))
    await settled()
    expect(titles()).toEqual(["Blue"])
  })

  it("is done when it was gone already", async () => {
    service.replies["DELETE /jobs/Red"] = refuses("There is no such video.", { code: "not_found", status: 404 })
    await open([job("Red", "waiting")])
    await press("Cancel Red")
    expect(rows()).toEqual([])
  })

  it.each([
    ["the service's words", refuses("Not now.", { code: "busy", status: 409 }), "Not now."],
    ["no answer", "down", DOWN],
    ["a lost login", "signed-out", "Sign in again at the top of the page."],
  ] as const)("says why it couldn't: %s", async (_, reply, words) => {
    service.replies["DELETE /jobs/Red"] = service.replies["DELETE /jobs/Blue"] = reply
    await open([job("Red", "waiting"), job("Blue", "ready")])
    await press("Cancel Red")
    expect(row("Red").getByRole("alert").textContent).toBe(words)
    await press("Delete Blue")
    await wait(1000)
    await answer("Delete")
    expect(within(question()!).getByRole("alert").textContent).toBe(words)
    await answer("Cancel")
    expect(titles()).toEqual(["Red", "Blue"])
  })
})

describe("no answer, or no login", () => {
  it.each([["down", DOWN], ["signed-out", "Sign in again at the top of the page."]] as const)(
    "is no longer said beside a button once the connection is back: %s", async (kind, words) => {
      await open([job("Red", "waiting"), job("Blue", "ready")])
      service.all = kind
      await press("Cancel Red")
      await press("Delete Blue")
      await wait(500)
      await answer("Delete")
      // At the row, in the question, and for no answer above the page too.
      expect(within(question()!).getByText(words)).toBeTruthy()
      expect(screen.getAllByText(words)).toHaveLength(kind === "down" ? 3 : 2)
      service.all = undefined
      await comeBack()
      expect(screen.queryByText(words)).toBeNull()
      // The question is still open.
      expect(question()).toBeTruthy()
    })

  it("leaves a refusal where it is", async () => {
    service.replies["DELETE /jobs/Red"] = refuses("Not now.", { code: "busy", status: 409 })
    await open([job("Red", "waiting"), job("Blue", "waiting")])
    await press("Cancel Red")
    service.all = "down"
    await press("Cancel Blue")
    service.all = undefined
    await comeBack()
    expect(row("Red").getByText("Not now.")).toBeTruthy()
  })
})

describe("Make again", () => {
  it("posts what was asked for, once, and the new one is on top", async () => {
    const red = job("Red", "failed")
    service.replies["POST /jobs"] = job("Red", "waiting", { id: "new" })
    await open([job("Blue", "ready"), red])
    button("Make again: Red").focus()
    await press("Make again: Red")
    await press("Make again: Red")
    expect(service.sent("/jobs")).toEqual([red.request])
    expect(titles()).toEqual(["Red", "Blue", "Red"])
    expect(rows()[0].textContent).toContain("Next up")
    expect(within(rows()[2]).getByRole("status").textContent).toBe("Making “Red”.")
    expect(document.activeElement).toBe(button("Make again: Red"))
  })

  it("says why it couldn't", async () => {
    service.replies["POST /jobs"] = refuses("Six videos are already waiting.", { code: "queue_full", status: 429 })
    await open([job("Red", "failed")])
    await press("Make again: Red")
    expect(row("Red").getByRole("alert").textContent).toBe("Six videos are already waiting.")
  })
})

describe("a set", () => {
  /** A part of a set of three. Its id is p and its number. */
  const part = (n: number, state: JobState, change: Partial<Job> = {}, title = "Show") =>
    job(title, state, {
      id: `p${n}`, kind: "clock", summary: "1080 50i, XDCAM HD422, 30 seconds", set: { id: "s", count: 3 },
      request: { kind: "clock", details: { title, part: `${n} of 3` }, output: evs }, ...change,
    })
  /** The three of them, newest first as the service has them. */
  const three = (...states: JobState[]) => states.map((state, i) => part(i + 1, state)).reverse()
  const group = () => within(screen.getByRole("heading", { name: "Show", level: 3 }).closest<HTMLElement>("[role=listitem]")!)
  const partTitles = () => within(group().getByRole("list")).getAllByRole("listitem").map((r) => r.querySelector("p")!.textContent)
  const all = () => screen.queryByRole("link", { name: "Download all parts of Show" })
  const deletedSets = () => service.fetch.mock.calls.filter(([url, init]) => init?.method === "DELETE" && url.includes("/sets/")).map(([url]) => url)

  it("is one group at the place of its newest, part 1 first", async () => {
    const [third, second, first] = three("waiting", "waiting", "waiting")
    await open([job("New", "ready"), third, job("Between", "ready"), second, first, job("Old", "ready")])
    const outer = [...list().getAllByRole("list")[0].children].map((e) => e.querySelector("h3, p")!.textContent)
    expect(outer).toEqual(["New", "Show", "Between", "Old"])
    expect(group().getByText("3 parts")).toBeTruthy()
    expect(partTitles()).toEqual(["Part 1 of 3", "Part 2 of 3", "Part 3 of 3"])
  })

  it("has ten parts in the order of their numbers", async () => {
    await open([10, 9, 2, 1].map((n) => part(n, "ready")))
    expect(partTitles().map((t) => t!.split(" ")[1])).toEqual(["1", "2", "9", "10"])
  })

  it("has in each row what a video on its own has", async () => {
    await open(three("ready", "drawing", "failed"))
    expect(row("Part 1 of 3").getByText("135 MB")).toBeTruthy()
    expect(row("Part 2 of 3").getByRole("progressbar", { name: "Show, part 2 of 3: Drawing" })).toBeTruthy()
    expect(row("Part 3 of 3").getByText("The disk was full.")).toBeTruthy()
    const controls = [...group().getByRole("list").querySelectorAll("button, a")].map((c) => c.getAttribute("aria-label"))
    expect(controls).toEqual([
      "Play Show, part 1 of 3", "Download Show, part 1 of 3", "Delete Show, part 1 of 3",
      "Cancel Show, part 2 of 3",
      "Make again: Show, part 3 of 3", "Delete Show, part 3 of 3",
    ])
  })

  it.each<[JobState[], string]>([
    [["waiting", "waiting", "waiting"], "0 of 3 ready"],
    [["ready", "drawing", "waiting"], "1 of 3 ready"],
    [["ready", "failed", "ready"], "2 of 3 ready, 1 failed"],
  ])("says how far it is: %j", async (states, line) => {
    await open(three(...states))
    expect(group().getByText((_, e) => e!.tagName === "P" && e!.textContent === line)).toBeTruthy()
    expect(all()).toBeNull()
  })

  it("can be downloaded as one once every part is ready, by a plain link", async () => {
    await open(three("ready", "ready", "writing"))
    has(three("ready", "ready", "ready"))
    await wait(1000)
    expect([all()!.getAttribute("href"), all()!.textContent]).toEqual(["/media/api/v1/sets/s/file", "Download all"])
    expect(group().queryByText(/of 3 ready/)).toBeNull()
    expect(group().getByText("405 MB")).toBeTruthy()
  })

  it("carries on with the parts that are left, down to one", async () => {
    canRemove("p1", "p2")
    await open(three("waiting", "ready", "ready"))
    await press("Cancel Show, part 1 of 3")
    expect(partTitles()).toEqual(["Part 2 of 3", "Part 3 of 3"])
    expect(group().getByText("2 of 3 parts")).toBeTruthy()
    expect(all()).toBeTruthy()
    await wait(500)
    await press("Delete Show, part 2 of 3")
    expect(within(question()!).getByRole("heading").textContent).toBe("Delete “Show, part 2 of 3”?")
    await wait(500)
    await answer("Delete")
    expect(partTitles()).toEqual(["Part 3 of 3"])
    expect(group().getByText("1 of 3 parts")).toBeTruthy()
    expect(all()).toBeTruthy()
    await wait(0)
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Show" }))
    // The last one takes its set with it.
    canRemove("p3")
    await wait(500)
    await press("Delete Show, part 3 of 3")
    await wait(500)
    await answer("Delete")
    await wait(0)
    expect(document.activeElement).toBe(heading())
  })

  describe("deleting all of it", () => {
    beforeEach(() => { service.replies["DELETE /sets/s"] = () => new Response(null, { status: 204 }) })

    it.each<[string, JobState[], string, string, string, string, string | null]>([
      ["finished", ["ready", "failed", "ready"], "Delete", "Delete all parts of “Show”?", "Cancel", "Delete all", null],
      ["waiting", ["waiting", "waiting", "waiting"], "Cancel", "Stop making all parts of “Show”?", "Carry on", "Stop all", null],
      ["part-way", ["ready", "drawing", "waiting"], "Cancel", "Stop making all parts of “Show”?", "Carry on", "Stop all", "The parts that are ready are deleted too."],
    ])("asks first: %s", async (_, states, word, title, no, yes, more) => {
      await open([...three(...states), job("Old", "ready")])
      const name = `${word} all parts of Show`
      expect(button(name).textContent).toBe(`${word} all`)
      button(name).focus()
      await press(name)
      expect(within(question()!).getByRole("heading").textContent).toBe(title)
      expect(within(question()!).queryByText("The parts that are ready are deleted too.")?.textContent ?? null).toBe(more)
      // The second tap of the one that asked.
      await wait(499)
      await answer(yes)
      expect(deletedSets()).toEqual([])
      await press(name)
      await wait(500)
      await answer(no)
      await wait(0)
      expect(document.activeElement).toBe(button(name))
      await press(name)
      await wait(500)
      await answer(yes)
      expect(deletedSets()).toEqual(["/media/api/v1/sets/s"])
      expect(titles()).toEqual(["Old"])
      await wait(0)
      expect(document.activeElement).toBe(heading())
    })

    it("doesn't ask again by itself once the question has gone: whether to stop", async () => {
      service.replies["POST /jobs"] = part(2, "waiting", { id: "new" })
      await open(three("ready", "failed", "drawing"))
      await press("Cancel all parts of Show")
      expect(question()).toBeTruthy()
      has(three("ready", "failed", "ready"))
      await wait(1000)
      expect(question()).toBeNull()
      await press("Make again: Show, part 2 of 3")
      expect(row("Part 2 of 3").getByText("Next up")).toBeTruthy()
      expect(question()).toBeNull()
      await press("Cancel all parts of Show")
      expect(question()).toBeTruthy()
    })

    it("doesn't ask again by itself once the question has gone: whether to delete", async () => {
      await open([job("Red", "drawing"), ...three("ready", "failed", "ready")])
      await press("Delete all parts of Show")
      expect(question()).toBeTruthy()
      // Made again in another tab.
      has([job("Red", "drawing"), ...three("ready", "drawing", "ready")])
      await wait(1000)
      expect(question()).toBeNull()
      has([job("Red", "drawing"), ...three("ready", "ready", "ready")])
      await wait(1000)
      expect(button("Delete all parts of Show")).toBeTruthy()
      expect(question()).toBeNull()
    })

    it("takes no other video out for a double tap", async () => {
      canRemove("Red")
      await open([...three("ready", "ready", "ready"), job("Red", "waiting")])
      await press("Delete all parts of Show")
      await wait(500)
      await answer("Delete all")
      await wait(499)
      await press("Cancel Red")
      expect(removed()).toEqual(["s"])
    })

    it("doesn't delete a set that was finished while it asked whether to stop", async () => {
      await open(three("ready", "ready", "drawing"))
      await press("Cancel all parts of Show")
      has(three("ready", "ready", "ready"))
      await wait(1000)
      expect(question()).toBeNull()
      expect(button("Delete all parts of Show")).toBeTruthy()
    })

    it("says why it couldn't", async () => {
      service.replies["DELETE /sets/s"] = refuses("Not now.", { code: "busy", status: 409 })
      await open(three("ready", "ready", "ready"))
      await press("Delete all parts of Show")
      await wait(500)
      await answer("Delete all")
      expect(within(question()!).getByRole("alert").textContent).toBe("Not now.")
      await answer("Cancel")
      expect(partTitles()).toHaveLength(3)
    })
  })

  describe("making a failed part again", () => {
    it("puts it back in the set, once for a double tap", async () => {
      const jobs = three("ready", "failed", "ready")
      service.replies["POST /jobs"] = part(2, "waiting", { id: "new" })
      await open([job("Blue", "ready"), ...jobs])
      button("Make again: Show, part 2 of 3").focus()
      act(() => { for (const _ of [1, 2]) button("Make again: Show, part 2 of 3").click() })
      await settled()
      expect(service.sent("/jobs")).toEqual([{ ...jobs[1].request, set: "s" }])
      expect(partTitles()).toEqual(["Part 1 of 3", "Part 2 of 3", "Part 3 of 3"])
      expect(row("Part 2 of 3").getByText("Next up")).toBeTruthy()
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Show" }))
      expect(news()).toBe("Making “Show, part 2 of 3”.")
      // What is under the finger now isn't pressed by the second tap.
      await press("Cancel Show, part 2 of 3")
      expect(removed()).toEqual([])
    })

    it("doesn't bring back a set that was deleted before the reply", async () => {
      let reply!: (r: Response) => void
      service.replies["POST /jobs"] = () => new Promise<Response>((resolve) => { reply = resolve })
      service.replies["DELETE /sets/s"] = () => new Response(null, { status: 204 })
      await open(three("ready", "failed", "ready"))
      await press("Make again: Show, part 2 of 3")
      await press("Delete all parts of Show")
      await wait(500)
      await answer("Delete all")
      reply(Response.json(part(2, "waiting", { id: "new" })))
      await settled()
      expect(list().getByText("Nothing here yet.")).toBeTruthy()
      expect(news()).toBe("")
    })

    it("is heard too when the list had it before the reply", async () => {
      let reply!: (r: Response) => void
      service.replies["POST /jobs"] = () => new Promise<Response>((resolve) => { reply = resolve })
      await open([job("Red", "drawing"), ...three("ready", "failed", "ready")])
      await press("Make again: Show, part 2 of 3")
      const again = part(2, "waiting", { id: "new" })
      has([again, job("Red", "drawing"), part(3, "ready"), part(1, "ready")])
      await wait(1000)
      reply(Response.json(again))
      await settled()
      expect(news()).toBe("Making “Show, part 2 of 3”.")
    })

    it("says why it couldn't", async () => {
      service.replies["POST /jobs"] = refuses("Six videos are already waiting.", { code: "queue_full", status: 429 })
      await open(three("ready", "failed", "ready"))
      await press("Make again: Show, part 2 of 3")
      expect(row("Part 2 of 3").getByRole("alert").textContent).toBe("Six videos are already waiting.")
    })
  })

  it("keeps the focus in the group when a part goes, and moves it on when the group does", async () => {
    await open(three("ready", "drawing", "ready"))
    button("Delete Show, part 1 of 3").focus()
    has([part(3, "ready"), part(2, "drawing")])
    await wait(1000)
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Show" }))
    button("Delete Show, part 3 of 3").focus()
    has([])
    await wait(1000)
    expect(document.activeElement).toBe(heading())
  })

  describe("to a screen reader", () => {
    it("is ready once, and not part by part", async () => {
      await open(three("drawing", "waiting", "waiting"))
      has(three("ready", "drawing", "waiting"))
      await wait(1000)
      expect(news()).toBe("")
      has(three("ready", "ready", "drawing"))
      await wait(1000)
      expect(news()).toBe("")
      has(three("ready", "ready", "ready"))
      await wait(1000)
      expect(news()).toBe("All parts of “Show” are ready.")
    })

    it("has failed parts, and is ready once they are gone or made again", async () => {
      canRemove("p2")
      await open(three("ready", "drawing", "waiting"))
      has(three("ready", "failed", "drawing"))
      await wait(1000)
      expect(news()).toBe("“Show, part 2 of 3” failed.")
      has(three("ready", "failed", "ready"))
      await wait(1000)
      expect(news()).toBe("“Show, part 2 of 3” failed.")
      await press("Delete Show, part 2 of 3")
      await wait(500)
      await answer("Delete")
      expect(news()).toBe("All parts of “Show” are ready.")
    })

    it("says it once when several parts fail together", async () => {
      await open(three("ready", "drawing", "waiting"))
      has(three("ready", "failed", "failed"))
      await wait(1000)
      expect(news()).toBe("2 parts of “Show” failed.")
    })
  })
})

describe("what was cleared", () => {
  const red: Cleared = { title: "Red", at: "2026-12-24T12:00:00Z", reason: "count" }
  const blue: Cleared = { title: "Blue", at: "2026-12-24T13:00:00Z", reason: "space" }

  it("is told until it is dismissed, which is remembered", async () => {
    await open([], [red])
    expect(list().getByText("Red was cleared. Only the newest 15 are kept.")).toBeTruthy()
    await press("Dismiss")
    expect(screen.queryByText(/was cleared/)).toBeNull()
    expect(document.activeElement).toBe(heading())
    // Nothing of a title is kept.
    expect(JSON.stringify({ ...localStorage })).not.toContain("Red")
    cleanup()

    await open([], [blue, red])
    expect(screen.queryByText(/^Red was cleared/)).toBeNull()
    expect(screen.getByText("Blue was cleared to make room.")).toBeTruthy()
  })

  it.each([
    ["count", "Red was cleared. Only the newest 15 are kept."],
    ["age", "Red was cleared after 30 days."],
    ["space", "Red was cleared to make room."],
  ] as const)("is told with the reason: %s", async (reason, words) => {
    await open([], [{ ...red, reason }])
    expect(list().getByText(words)).toBeTruthy()
  })
})
