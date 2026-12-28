// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { MediaShell } from "@/components/media/MediaShell"
import { Preview } from "@/components/media/Preview"
import { Field } from "@/components/media/field"
import type { IdentDetails, JobRequest } from "@/lib/media/types"
import { fakeBrowser } from "./browser"
import { evs } from "./options"
import { fakeService, refuses, settled } from "./service"

const FAILED = "The preview didn't load."
const GETTING = "Getting the sound ready. A new name can take half a minute."
const ident = (details: Partial<IdentDetails> = {}): JobRequest =>
  ({ kind: "ident", details: { name: "Red", tracks: 8, ...details }, output: evs })

let service: ReturnType<typeof fakeService>
let browser: ReturnType<typeof fakeBrowser>
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  service = fakeService()
  service.replies["GET /me"] = { user: "sam" }
  browser = fakeBrowser()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const page = (request: JobRequest, sound = true) => (
  <MediaShell current="idents"><input aria-label="Typed" /><Preview request={request} sound={sound} /></MediaShell>
)
/** The page, once it has reached the service. */
async function open(request = ident(), sound = true) {
  const { rerender } = render(page(request, sound))
  await settled()
  return { change: (next: JobRequest) => rerender(page(next, sound)) }
}
const shown = () => browser.clip.show.mock.calls.map(([n]) => n)
const button = (name: string) => screen.getByRole("button", { name })

describe("the picture", () => {
  it("is one frame that takes no taps and no focus", async () => {
    await open()
    expect(document.querySelectorAll("iframe")).toHaveLength(1)
    const frame = browser.frame()!
    expect([frame.getAttribute("src"), frame.title, frame.tabIndex]).toEqual(["/media/api/v1/draw/", "Preview", -1])
    expect(frame.style.pointerEvents).toBe("none")
  })

  it("prepares each change, and moves at the rate of the video", async () => {
    const { change } = await open()
    await browser.load()
    expect(browser.clip.prepare.mock.calls).toEqual([[ident()]])
    browser.tick(1000)
    browser.tick(1010) // still the first frame at 25 a second
    browser.tick(1040)
    browser.tick(1200)
    browser.tick(1000 + 4040) // past the end, so from the start again
    expect(shown()).toEqual([0, 1, 5, 1])

    change(ident({ name: "Blue" }))
    expect(browser.clip.prepare).toHaveBeenCalledTimes(2)
    expect(browser.clip.prepare).toHaveBeenLastCalledWith(ident({ name: "Blue" }))
    browser.clip.show.mockClear()
    browser.tick(1000 + 4040)
    expect(shown()).toEqual([1])
  })

  // A clock can begin with bars and tone. Starting again at each key would never reach its title.
  it("carries on from where it is while someone types", async () => {
    const { change } = await open()
    await browser.load()
    browser.tick(1000)
    browser.tick(3000)
    for (const [name, at] of [["B", 3040], ["Bl", 3080], ["Blu", 3120]] as const) {
      change(ident({ name }))
      browser.tick(at)
    }
    expect(shown()).toEqual([0, 50, 51, 52, 53])
  })

  it("isn't prepared again for the same request", async () => {
    const { change } = await open()
    await browser.load()
    change(ident())
    expect(browser.clip.prepare).toHaveBeenCalledTimes(1)
  })

  it("rests while off screen or the page is hidden", async () => {
    await open()
    await browser.load()
    expect(browser.animating()).toBe(true)
    browser.onScreen(false)
    expect(browser.animating()).toBe(false)
    browser.onScreen(true)
    expect(browser.animating()).toBe(true)
    browser.hide(true)
    expect(browser.animating()).toBe(false)
    browser.hide(false)
    expect(browser.animating()).toBe(true)
  })

  it("is a still from the middle for someone who prefers less motion", async () => {
    browser.lessMotion(true)
    const { change } = await open()
    await browser.load()
    expect(shown()).toEqual([50])
    expect(browser.animating()).toBe(false)
    change(ident({ name: "Blue" }))
    expect(shown()).toEqual([50, 50])
  })

  it("says what is missing instead of showing older settings", async () => {
    const { change } = await open()
    await browser.load()
    browser.clip.prepare.mockReturnValueOnce({ error: { field: "output.tc", message: "Type the timecode like 10:00:00:00." } })
    change(ident({ name: "Blue" }))
    expect(screen.getByText("Type the timecode like 10:00:00:00.")).toBeTruthy()
    expect(browser.animating()).toBe(false)
    change(ident({ name: "Green" }))
    expect(screen.queryByText("Type the timecode like 10:00:00:00.")).toBeNull()
    expect(browser.animating()).toBe(true)
  })

  it("says it in the page's own words where it has some, as the drawing doesn't know what the boxes are", async () => {
    const { change } = await open()
    await browser.load()
    browser.clip.prepare.mockReturnValue({ error: { field: "details.seconds", message: "This has to be a whole number from 5 to 3600." } })
    change({ kind: "countdown", details: { mode: "time", seconds: 0, until: "19:30" }, output: evs })
    expect(screen.getByText("Type a whole number of minutes, from 1 to 60.")).toBeTruthy()
    expect(screen.queryByText(/3600/)).toBeNull()
  })
})

describe("a picture that doesn't load", () => {
  /** Not the shell's button of that name, above the page. */
  const again = () => within(screen.getByText(FAILED).parentElement!).getByRole("button", { name: "Try again" })
  const ways: [string, () => Promise<unknown>][] = [
    ["a page without a drawing", () => browser.load(() => ({}))],
    ["a page of another site", () => browser.load(() => { throw new DOMException("cross-origin", "SecurityError") })],
    ["a drawing that can't get ready", () => {
      browser.clip.ready = Promise.reject(new Error("fonts"))
      return browser.load()
    }],
    ["nothing for ten seconds", () => act(() => vi.advanceTimersByTimeAsync(10_000))],
  ]

  it.each(ways)("says so after %s, and loads again when asked", async (_, fail) => {
    await open()
    fireEvent.change(screen.getByLabelText("Typed"), { target: { value: "kept" } })
    expect(screen.queryByText(FAILED)).toBeNull()
    await fail()
    expect(screen.getByText(FAILED)).toBeTruthy()
    expect(browser.frame()).toBeNull()
    expect(screen.getByLabelText<HTMLInputElement>("Typed").value).toBe("kept")

    browser.clip.ready = Promise.resolve()
    fireEvent.click(button("Try again"))
    expect(screen.queryByText(FAILED)).toBeNull()
    await browser.load()
    browser.tick(0)
    expect(shown()).toEqual([0])
  })

  it.each([
    ["it is pressed", () => fireEvent.click(again())],
    ["the service is back", () => {
      fireEvent(window, new Event("focus"))
      return settled()
    }],
  ])("keeps the focus at the picture when Try again goes because %s", async (_, go) => {
    await open()
    service.replies["GET /me"] = "down"
    await browser.load(() => ({}))
    await settled()
    again().focus()
    await go()
    expect(screen.queryByText(FAILED)).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Preview" }))
  })

  it("leaves the focus alone when it was elsewhere", async () => {
    await open()
    await browser.load(() => ({}))
    screen.getByLabelText("Typed").focus()
    fireEvent.click(button("Try again"))
    expect(document.activeElement).toBe(screen.getByLabelText("Typed"))
  })

  it("gives it the whole ten seconds, and no longer than it needs", async () => {
    await open()
    await act(() => vi.advanceTimersByTimeAsync(9_900))
    expect(screen.queryByText(FAILED)).toBeNull()
    await browser.load()
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(screen.queryByText(FAILED)).toBeNull()
  })

  it("finds out about a lost login, and loads by itself after signing in", async () => {
    await open()
    service.replies["GET /me"] = "signed-out"
    await browser.load(() => ({}))
    await settled()
    expect(screen.getByText("You've been signed out.")).toBeTruthy()
    expect(screen.getByText(FAILED)).toBeTruthy()

    fireEvent(window, new Event("focus"))
    await settled()
    expect(screen.queryByText(FAILED)).toBeNull()
    expect(browser.frame()).toBeTruthy()
  })
})

describe("the sound", () => {
  it("isn't offered for a video without one", async () => {
    await open(ident(), false)
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("starts inside the click, before anything else can happen", async () => {
    await open()
    // Not fireEvent, whose act would let effects run first.
    button("Play with sound").click()
    expect(browser.sound.played).toHaveLength(1)
    expect(browser.sound.played[0]).toMatch(/^\/media\/api\/v1\/sound\?spec=[\w-]+$/)
    await settled()
  })

  it("waits calmly for it, then the picture keeps time with it", async () => {
    await open()
    await browser.load()
    fireEvent.click(button("Play with sound"))
    expect(screen.getByText(GETTING)).toBeTruthy()
    expect(button("Stop")).toBeTruthy()
    browser.tick(0)
    expect(shown()).toEqual([0]) // still moving meanwhile

    browser.sound.starts(17.5)
    expect(screen.queryByText(GETTING)).toBeNull()
    expect(browser.clip.prepare).toHaveBeenLastCalledWith({ ...ident(), soundSeconds: 17.5 })
    browser.clip.show.mockClear()
    browser.sound.currentTime = 2.01
    browser.tick(99_000)
    browser.sound.currentTime = 3
    browser.tick(99_020)
    expect(shown()).toEqual([50, 75])

    browser.sound.ends()
    expect(button("Play with sound")).toBeTruthy()
    expect(browser.clip.prepare).toHaveBeenLastCalledWith(ident())
  })

  it("tells the drawing nothing of the sound's length but for an ident", async () => {
    const clock: JobRequest = { kind: "clock", details: { seconds: 30 }, output: evs }
    await open(clock)
    await browser.load()
    fireEvent.click(button("Play with sound"))
    browser.sound.starts(30)
    expect(browser.clip.prepare).toHaveBeenLastCalledWith(clock)
  })

  it.each([["while it is being fetched", false], ["while it plays", true]])("stops when asked, %s", async (_, playing) => {
    await open()
    fireEvent.click(button("Play with sound"))
    if (playing) browser.sound.starts(17.5)
    fireEvent.click(button("Stop"))
    expect([browser.sound.paused, browser.sound.src()]).toEqual([true, null])
    expect(button("Play with sound")).toBeTruthy()
    expect(screen.queryByText(GETTING)).toBeNull()
    // The browser says that playing was cut short. That isn't a fault.
    await act(async () => browser.sound.refuse(new DOMException("stopped", "AbortError")))
    await settled()
    expect(service.asked("/me")).toBe(0)
  })

  it("stops at any change", async () => {
    const { change } = await open()
    fireEvent.click(button("Play with sound"))
    change(ident({ logoSize: "l" }))
    expect([browser.sound.paused, browser.sound.src()]).toEqual([true, null])
    expect(button("Play with sound")).toBeTruthy()
  })

  it("stops when the phone stops it", async () => {
    await open()
    fireEvent.click(button("Play with sound"))
    browser.sound.starts(17.5)
    browser.sound.paused = true
    fireEvent.pause(document.querySelector("audio")!)
    expect(button("Play with sound")).toBeTruthy()
  })

  it("asks for a name first", async () => {
    await open(ident({ name: "" }))
    fireEvent.click(button("Play with sound"))
    expect(browser.sound.played).toEqual([])
    expect(screen.getByText("Type a name first.")).toBeTruthy()
  })

  it("goes to the field that is wrong, where there is a form", async () => {
    const onProblem = vi.fn()
    render(
      <MediaShell current="idents">
        <Preview request={ident({ name: "" })} sound onProblem={onProblem} />
        <Field name="details.name"><input aria-label="Name" /></Field>
      </MediaShell>,
    )
    await settled()
    fireEvent.click(button("Play with sound"))
    expect(browser.sound.played).toEqual([])
    expect(onProblem).toHaveBeenLastCalledWith({ field: "details.name", message: "Type a name first." })
    expect(document.activeElement).toBe(screen.getByLabelText("Name"))
    // Said at the field, and only there.
    expect(screen.queryByText("Type a name first.")).toBeNull()
  })

  describe("while a new name is spoken", () => {
    const asks = () => service.fetch.mock.calls.map(([url]) => url).filter((url) => url.includes("/sound/progress"))
    const bar = () => screen.queryByRole("progressbar")?.getAttribute("aria-valuenow") ?? null
    const second = async () => {
      await act(() => vi.advanceTimersByTimeAsync(1000))
      await settled()
    }
    /** What the service answers, for exactly the sound that is played. */
    const answers = (reply: (typeof service.replies)[string]) => {
      const spec = browser.sound.played.at(-1)!.split("?")[1]
      service.replies[`GET /sound/progress?${spec}`] = reply
    }

    it("shows how far it is, asked once a second, until it is heard", async () => {
      await open()
      fireEvent.click(button("Play with sound"))
      expect([asks(), bar()]).toEqual([[], null])
      answers({ progress: 0 })
      await second()
      expect(bar()).toBe("0")
      answers({ progress: 0.25 })
      await second()
      expect([asks().length, bar()]).toEqual([2, "25"])
      expect(screen.getByText(GETTING)).toBeTruthy()
      browser.sound.starts(17.5)
      expect(bar()).toBeNull()
      await second()
      expect(asks()).toHaveLength(2)
    })

    it("never asks again before it has an answer", async () => {
      await open()
      fireEvent.click(button("Play with sound"))
      answers("never")
      await second()
      await second()
      expect(asks()).toHaveLength(1)
    })

    it.each([
      ["a sound that is there at once", { progress: null }], ["a service that can't tell", refuses("No.", { code: "not_found", status: 404 })],
      ["nonsense", { progress: "half" }], ["no answer", "down" as const],
    ])("shows no bar for %s, and leaves it at that", async (_, reply) => {
      await open()
      fireEvent.click(button("Play with sound"))
      answers(reply)
      await second()
      await second()
      expect([asks().length, bar()]).toEqual([1, null])
      expect(screen.getByText(GETTING)).toBeTruthy()
      expect(button("Stop")).toBeTruthy()
      expect(screen.queryByText("The video service isn't answering.")).toBeNull()
    })

    it.each([
      ["it is stopped", () => fireEvent.click(button("Stop"))],
      ["it fails", () => browser.sound.fails()],
    ])("is done with when %s", async (_, end) => {
      await open()
      fireEvent.click(button("Play with sound"))
      answers({ progress: 0.5 })
      await second()
      expect(bar()).toBe("50")
      await end()
      await second()
      expect([asks().length, bar()]).toEqual([1, null])
      // The next one starts from nothing.
      fireEvent.click(button("Play with sound"))
      expect(bar()).toBeNull()
    })
  })

  it("says when it didn't load", async () => {
    await open()
    fireEvent.click(button("Play with sound"))
    await browser.sound.fails()
    await settled()
    expect(service.asked("/me")).toBe(1)
    expect(screen.getByText("The sound didn't load. Try again.")).toBeTruthy()
    expect(button("Play with sound")).toBeTruthy()
  })

  it("says when it was a lost login instead", async () => {
    await open()
    service.replies["GET /me"] = "signed-out"
    fireEvent.click(button("Play with sound"))
    await browser.sound.fails()
    await settled()
    expect(screen.getByText("You've been signed out.")).toBeTruthy()
    expect(screen.queryByText(/The sound didn't load/)).toBeNull()
  })

  it("forgets a failure once it is played again", async () => {
    await open()
    let answer!: (r: Response) => void
    service.replies["GET /me"] = () => new Promise<Response>((resolve) => { answer = resolve })
    fireEvent.click(button("Play with sound"))
    await browser.sound.fails()
    fireEvent.click(button("Play with sound"))
    answer(Response.json({ user: "sam" }))
    await settled()
    expect(screen.getByText(GETTING)).toBeTruthy()
  })

  it("still says so when the service won't tell who is asking", async () => {
    await open()
    service.replies["GET /me"] = refuses("No.", { code: "forbidden", status: 403 })
    fireEvent.click(button("Play with sound"))
    await browser.sound.fails()
    await settled()
    expect(screen.getByText("The sound didn't load. Try again.")).toBeTruthy()
  })
})
