// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { LiveCountdown } from "@/components/media/LiveCountdown"
import { fakeBrowser } from "./browser"

const NOW = Date.parse("2027-01-10T18:00:00.000Z")
/** Ten minutes from now, to the second. */
const live = { target: NOW + 600_000, startedAt: NOW, until: "18:10", title: "Kick-off", look: "bar", logoSize: "m" }

let browser: ReturnType<typeof fakeBrowser>
let request: ReturnType<typeof vi.fn>
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: NOW })
  browser = fakeBrowser()
  request = vi.fn(async () => ({ released: false, release: vi.fn(async () => {}) }))
  vi.stubGlobal("fetch", vi.fn())
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const [on, key] of [[navigator, "wakeLock"], [document, "fullscreenEnabled"], [document, "fullscreenElement"], [document, "exitFullscreen"], [document.documentElement, "requestFullscreen"]] as const) {
    Reflect.deleteProperty(on, key)
  }
})

const store = (what: unknown = live) => localStorage.setItem("media.live", typeof what === "string" ? what : JSON.stringify(what))
async function open(what: unknown = live) {
  store(what)
  render(<LiveCountdown />)
  await browser.load()
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const drawn = () => browser.clip.countdown.mock.calls.map(([d]) => d.remaining)
const last = () => browser.clip.countdown.mock.lastCall![0]
const picture = () => screen.getByRole("img")

describe("the number", () => {
  it("is drawn with all that the picture shows", async () => {
    await open()
    expect(browser.clip.countdown.mock.calls).toEqual([
      [{ remaining: 600, total: 600, title: "Kick-off", until: "18:10", look: "bar", logoSize: "m" }],
    ])
  })

  it("changes exactly on the second, once", async () => {
    vi.setSystemTime(NOW + 300)
    await open()
    expect(drawn()).toEqual([600])
    await wait(699)
    expect(drawn()).toEqual([600])
    await wait(1)
    expect(drawn()).toEqual([600, 599])
    await wait(999)
    expect(drawn()).toEqual([600, 599])
    await wait(1)
    expect(drawn()).toEqual([600, 599, 598])
  })

  it("is right however late the timer fires, and on the second again after that", async () => {
    await open()
    vi.setSystemTime(NOW + 10_400)
    await act(() => vi.advanceTimersToNextTimerAsync()) // a second later
    expect(drawn()).toEqual([600, 589])
    await wait(599)
    expect(last().remaining).toBe(589)
    await wait(1)
    expect(last().remaining).toBe(588)
  })

  it("has one timer, however long it runs", async () => {
    await open()
    for (let i = 0; i < 120; i++) await wait(1000)
    expect(vi.getTimerCount()).toBe(1)
    expect(drawn()).toEqual(Array.from({ length: 121 }, (_, i) => 600 - i))
  })

  it("is right at once when the page is seen again", async () => {
    await open()
    browser.hide(true)
    vi.setSystemTime(NOW + 300_500)
    browser.hide(false)
    expect(last().remaining).toBe(300)
    await wait(499)
    expect(last().remaining).toBe(300)
    await wait(1)
    expect(last().remaining).toBe(299)
    expect(vi.getTimerCount()).toBe(1)
  })

  it("stays at 0:00 after the time, with nothing left to run", async () => {
    await open()
    await wait(600_000)
    expect(last().remaining).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    const times = drawn().length
    await wait(86_400_000)
    expect(drawn()).toHaveLength(times)
  })
})

describe("a reload", () => {
  it("carries on, so the bar doesn't fill up again", async () => {
    await open()
    cleanup()
    vi.setSystemTime(NOW + 240_000)
    render(<LiveCountdown />)
    await browser.load()
    expect(last()).toMatchObject({ remaining: 360, total: 600 })
  })

  it("doesn't jump to tomorrow after the time", async () => {
    vi.setSystemTime(NOW + 3_600_000)
    await open()
    expect(last()).toMatchObject({ remaining: 0, total: 600 })
  })
})

describe("with nothing to show", () => {
  it.each<[string, unknown]>([
    ["nothing", undefined], ["no JSON", "{"], ["null", null], ["a list", []], ["text for a time", { ...live, target: "soon" }],
    ["no title", { ...live, title: undefined }], ["an odd time", { ...live, until: "25:00" }], ["an odd logo", { ...live, logoSize: 4 }],
    ["an end before the start", { ...live, startedAt: live.target }],
  ])("leads to where one is set up: %s", (_, what) => {
    if (what !== undefined) store(what)
    render(<LiveCountdown />)
    expect(screen.getByText(/no countdown/)).toBeTruthy()
    expect(screen.getByRole("link").getAttribute("href")).toBe("/media/countdown/")
    expect(browser.frame()).toBeNull()
    expect(request).not.toHaveBeenCalled()
  })

  it("says neither before it has looked", () => {
    const html = renderToStaticMarkup(<LiveCountdown />)
    expect(html).not.toMatch(/no countdown|Kick-off/)
  })
})

describe("the picture", () => {
  it("has the title in its name, and nowhere else", async () => {
    document.title = "Live countdown"
    await open()
    expect(picture().getAttribute("aria-label")).toBe("Kick-off, counting down to 18:10")
    expect(document.title).toBe("Live countdown")
    expect(location.href).not.toContain("Kick")
    expect(document.body.textContent).not.toContain("Kick")
  })

  it("has a name without a title", async () => {
    await open({ ...live, title: "" })
    expect(picture().getAttribute("aria-label")).toBe("Counting down to 18:10")
  })

  it("lets taps and keys through its frame", async () => {
    await open()
    const frame = browser.frame()!
    expect([frame.style.pointerEvents, frame.tabIndex]).toEqual(["none", -1])
  })
})

describe("the buttons", () => {
  const bar = () => screen.getByRole("link", { name: "Close" }).parentElement!
  const shown = () => bar().dataset.shown === "true"
  const move = (x: number, pointerType = "mouse") => fireEvent(window, Object.assign(new Event("pointermove"), { pointerType, screenX: x, screenY: 0 }))

  it.each<[string, () => void]>([
    ["a tap on the picture", () => fireEvent.click(picture())],
    ["a key", () => fireEvent.keyDown(window, { key: "a" })],
    ["a move of the mouse", () => { move(1); move(2) }],
  ])("come with %s, and go after three seconds", async (_, wake) => {
    await open()
    expect(shown()).toBe(false)
    wake()
    expect(shown()).toBe(true)
    await wait(2999)
    expect(shown()).toBe(true)
    await wait(1)
    expect(shown()).toBe(false)
  })

  it("stay three seconds from the last of those", async () => {
    await open()
    fireEvent.click(picture())
    await wait(2000)
    fireEvent.click(picture())
    await wait(2000)
    expect(shown()).toBe(true)
    await wait(1000)
    expect(shown()).toBe(false)
  })

  it("don't come for a mouse that lies still, nor early for a finger", async () => {
    await open()
    // Browsers send these when the page under the mouse changes.
    move(5)
    move(5)
    expect(shown()).toBe(false)
    // It would bring a button under the finger before the tap is over.
    move(6, "touch")
    move(7, "touch")
    expect(shown()).toBe(false)
  })

  it("stay while one has the focus", async () => {
    await open()
    act(() => screen.getByRole("link", { name: "Close" }).focus())
    expect(shown()).toBe(true)
    await wait(60_000)
    expect(shown()).toBe(true)
    act(() => screen.getByRole("link", { name: "Close" }).blur())
    await wait(3000)
    expect(shown()).toBe(false)
  })

  it("close it by going back to the form", async () => {
    await open()
    expect(screen.getByRole("link", { name: "Close" }).getAttribute("href")).toBe("/media/countdown/")
  })

  it("have no full screen where there is none", async () => {
    await open()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("go to the full screen and back, and leave Escape to the browser", async () => {
    const enter = vi.fn(async () => {})
    const leave = vi.fn(async () => {})
    Object.assign(document.documentElement, { requestFullscreen: enter })
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true })
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: leave })
    await open()
    const button = screen.getByRole("button", { name: "Full screen" })
    button.focus()
    fireEvent.click(button)
    expect(enter).toHaveBeenCalledTimes(1)
    // Or it would keep the buttons over the picture.
    expect(document.activeElement).toBe(document.body)
    await wait(3000)
    expect(shown()).toBe(false)

    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: document.documentElement })
    fireEvent(document, new Event("fullscreenchange"))
    expect(fireEvent.keyDown(window, { key: "Escape" })).toBe(true)
    expect(picture()).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Leave full screen" }))
    expect(leave).toHaveBeenCalledTimes(1)
  })

  it("don't mind a full screen that is refused", async () => {
    Object.assign(document.documentElement, { requestFullscreen: async () => { throw new TypeError("no") } })
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true })
    await open()
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }))
    await wait(1000)
    expect(last().remaining).toBe(599)
  })
})

describe("keeping the screen on", () => {
  it("is asked for, and again when the page is back", async () => {
    await open()
    expect(request.mock.calls).toEqual([["screen"]])
    browser.hide(true)
    expect(request).toHaveBeenCalledTimes(1)
    browser.hide(false)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each(["refused", "missing"])("changes nothing when it is %s", async (how) => {
    if (how === "missing") Reflect.deleteProperty(navigator, "wakeLock")
    else request.mockRejectedValue(new DOMException("no", "NotAllowedError"))
    await open()
    await wait(1000)
    expect(drawn()).toEqual([600, 599])
    expect(screen.queryByRole("alert")).toBeNull()
  })
})

describe("the drawing page", () => {
  const plain = () => picture().textContent

  it("is all it needs: nothing else is asked for", async () => {
    await open()
    await wait(60_000)
    expect(fetch).not.toHaveBeenCalled()
    expect(last().remaining).toBe(540)
  })

  it.each<[string, () => Promise<unknown>]>([
    ["is a login page from elsewhere", () => browser.load(() => { throw new DOMException("no", "SecurityError") })],
    ["is an error page", () => browser.load(() => ({}))],
    ["never gets ready", () => {
      browser.clip.ready = Promise.reject(new Error("fonts"))
      return browser.load()
    }],
    ["doesn't come", () => wait(10_000)],
  ])("is replaced by plain numbers when it %s", async (_, happen) => {
    store()
    render(<LiveCountdown />)
    await happen()
    expect(browser.frame()).toBeNull()
    expect(browser.clip.countdown).not.toHaveBeenCalled()
    const before = 600 - Math.round((Date.now() - NOW) / 1000)
    const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
    expect(plain()).toBe(clock(before))
    await wait(1000)
    expect(plain()).toBe(clock(before - 1))
    expect(picture().getAttribute("aria-label")).toContain("Kick-off")
    expect(vi.getTimerCount()).toBe(1)
  })

  it("is replaced by plain numbers when it can't draw", async () => {
    browser.clip.countdown.mockImplementation(() => { throw new Error("no such look") })
    await open()
    expect(plain()).toBe("10:00")
  })
})
