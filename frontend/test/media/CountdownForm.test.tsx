// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { CountdownForm } from "@/components/media/CountdownForm"
import { MediaShell } from "@/components/media/MediaShell"
import { fakeBrowser } from "./browser"
import { evs, phone } from "./options"
import { fakeService, refuses, settled } from "./service"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))

let service: ReturnType<typeof fakeService>
let browser: ReturnType<typeof fakeBrowser>
beforeEach(() => {
  push.mockReset()
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  service = fakeService()
  service.replies["POST /estimate"] = { bytes: 135e6, seconds: 60, warn: false, fits: true, startAt: null }
  service.replies["POST /jobs"] = { id: "1", title: "Countdown", state: "waiting", request: {} }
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

async function open() {
  render(<MediaShell current="countdown"><CountdownForm /></MediaShell>)
  await settled()
}
const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const type = (label: string, value: string) => fireEvent.change(box(label), { target: { value } })
const choose = (group: string, name: string) =>
  fireEvent.click(within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name }))
const make = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Make video" }))
  await settled()
  return service.sent("/jobs").at(-1)
}
const field = (name: string) => within(document.querySelector<HTMLElement>(`[data-field="${name}"]`)!)
const live = () => screen.queryByRole("button", { name: "Show it live" })
const RANGE = "Make it between 5 seconds and 60 minutes."

describe("a length", () => {
  it("is what a new device starts with", async () => {
    await open()
    expect(["Minutes", "Seconds"].map((l) => box(l).value)).toEqual(["5", "0"])
    expect(screen.queryByLabelText("Counts down to")).toBeNull()
    expect(live()).toBeNull()
    expect(await make()).toEqual({
      kind: "countdown", details: { mode: "length", seconds: 300, look: "numbers", logoSize: "m" }, output: phone,
    })
  })

  it("sends exactly what is on screen, and previews the same", async () => {
    await open()
    await browser.load()
    type("Minutes", "1")
    type("Seconds", "30")
    type("Title", " Kick-off ")
    choose("Look", "Bar")
    choose("As time passes, the bar", "Fills")
    choose("Logo size", "None")
    choose("File for", "EVS")
    type("Timecode starts at", "01:00:00:00")
    const sent = {
      kind: "countdown",
      details: { mode: "length", seconds: 90, title: "Kick-off", look: "bar", bar: "fill", logoSize: "none" },
      output: { ...evs, tc: "01:00:00:00" },
    }
    expect(browser.clip.prepare).toHaveBeenLastCalledWith(sent)
    expect(await make()).toEqual(sent)
  })

  it.each([["", "10", 10], ["2", "", 120], ["0", "90", 90], ["60", "0", 3600]])("can be %j minutes and %j seconds", async (m, s, seconds) => {
    await open()
    type("Minutes", m)
    type("Seconds", s)
    expect((await make()).details.seconds).toBe(seconds)
  })

  it.each([["", ""], ["0", "0"], ["0", "4"], ["60", "1"], ["a", "30"], ["1", "-5"]])("can't be %j minutes and %j seconds", async (m, s) => {
    await open()
    type("Minutes", m)
    type("Seconds", s)
    expect(await make()).toBeUndefined()
    expect(field("details.seconds").getByRole("alert").textContent).toBe(RANGE)
    expect(document.activeElement).toBe(box("Minutes"))
    expect([box("Minutes").value, box("Seconds").value]).toEqual([m, s])
    const message = field("details.seconds").getByRole("alert")
    for (const one of [box("Minutes"), box("Seconds")]) {
      expect([one.getAttribute("aria-invalid"), one.getAttribute("aria-describedby")]).toEqual(["true", message.id])
    }
    type("Minutes", "5")
    type("Seconds", "0")
    expect(box("Minutes").hasAttribute("aria-invalid") || box("Seconds").hasAttribute("aria-describedby")).toBe(false)
  })
})

describe("to a time", () => {
  it("sends when it ends and how long before that it starts", async () => {
    await open()
    choose("Count", "To a time")
    expect(screen.queryByLabelText("Seconds")).toBeNull()
    expect(box("Counts down to").type).toBe("time")
    type("Counts down to", "19:30")
    type("Starts", "10")
    expect(screen.getByText("minutes before")).toBeTruthy()
    expect((await make()).details).toEqual({ mode: "time", seconds: 600, until: "19:30", look: "numbers", logoSize: "m" })
  })

  it("says when to start the video", async () => {
    service.replies["POST /estimate"] = { bytes: 135e6, seconds: 60, warn: false, fits: true, startAt: "19:20:00" }
    await open()
    choose("Count", "To a time")
    type("Counts down to", "19:30")
    await act(() => vi.advanceTimersByTimeAsync(400))
    await settled()
    expect(screen.getByText(/Start the video at 19:20:00\./)).toBeTruthy()
  })

  it("leaves out the rates that drift, and the timecode", async () => {
    await open()
    expect(box("Timecode starts at")).toBeTruthy()
    choose("Count", "To a time")
    const off = [...screen.getByLabelText<HTMLSelectElement>("Frame rate", { selector: "select" }).options].filter((o) => o.disabled).map((o) => o.value)
    expect(off).toEqual(expect.arrayContaining(["59.94p", "29.97p", "23.98p"]))
    expect(off).not.toContain("50p")
    expect(screen.getByText("23.98, 29.97 and 59.94 drift from the clock, so they can't count to a time.")).toBeTruthy()
    expect(screen.queryByLabelText("Timecode starts at")).toBeNull()
  })

  it("needs the time", async () => {
    await open()
    choose("Count", "To a time")
    expect(await make()).toBeUndefined()
    expect(field("details.until").getByRole("alert").textContent).toBe("Pick the time to count down to.")
    expect(document.activeElement).toBe(box("Counts down to"))
  })

  it.each(["", "0", "61", "1.5"])("can't start %j minutes before", async (minutes) => {
    await open()
    choose("Count", "To a time")
    type("Counts down to", "19:30")
    type("Starts", minutes)
    expect(await make()).toBeUndefined()
    expect(field("details.seconds").getByRole("alert").textContent).toBe("Type a whole number of minutes, from 1 to 60.")
  })

  it("can be shown live once there is a time, whatever else is wrong", async () => {
    await open()
    choose("Count", "To a time")
    expect(live()).toBeNull()
    type("Counts down to", "19:30")
    type("Starts", "")
    expect(live()).toBeTruthy()
    type("Counts down to", "")
    expect(live()).toBeNull()
  })

  it("starts the live one at the press, with what is on screen", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: new Date(2027, 0, 10, 19, 0, 0, 250) })
    await open()
    choose("Count", "To a time")
    type("Counts down to", "19:30")
    type("Title", " Kick-off ")
    choose("Look", "Bar")
    choose("As time passes, the bar", "Fills")
    choose("Logo size", "Large")
    expect(localStorage.getItem("media.live")).toBeNull()
    vi.setSystemTime(new Date(2027, 0, 10, 19, 5, 0, 250))
    // Stored by the time it is there.
    let there: string | null = null
    push.mockImplementationOnce(() => { there = localStorage.getItem("media.live") })
    fireEvent.click(live()!)
    // In the same document, or an iPhone wouldn't count the press as one on that page and let the screen go dark.
    expect(push.mock.calls).toEqual([["/media/countdown/live/"]])
    expect(there).toBe(localStorage.getItem("media.live"))
    expect(JSON.parse(localStorage.getItem("media.live")!)).toEqual({
      target: new Date(2027, 0, 10, 19, 30).getTime(),
      startedAt: new Date(2027, 0, 10, 19, 5, 0, 250).getTime(),
      until: "19:30", title: "Kick-off", look: "bar", bar: "fill", logoSize: "l",
    })
  })

  it("keeps the length for going back to it", async () => {
    await open()
    type("Minutes", "1")
    type("Seconds", "30")
    choose("Count", "To a time")
    type("Starts", "20")
    choose("Count", "A length")
    expect([box("Minutes").value, box("Seconds").value]).toEqual(["1", "30"])
    expect((await make()).details.seconds).toBe(90)
    choose("Count", "To a time")
    expect(box("Starts").value).toBe("20")
  })
})

it("has no sound, and says so", async () => {
  await open()
  expect(screen.queryByRole("button", { name: "Play with sound" })).toBeNull()
  expect(screen.getByText(/no sound/)).toBeTruthy()
})

it("has the looks of the service", async () => {
  await open()
  expect(within(screen.getByRole("radiogroup", { name: "Look" })).getAllByRole("radio").map((r) => r.parentElement!.textContent)).toEqual(["Numbers", "Bar"])
})

it("lets a bar drain, or fill, where there is one", async () => {
  await open()
  expect(screen.queryByRole("radiogroup", { name: "As time passes, the bar" })).toBeNull()
  await browser.load()
  const previewed = () => browser.clip.prepare.mock.lastCall![0].details
  choose("Look", "Bar")
  expect(previewed()).toMatchObject({ look: "bar", bar: "drain" })
  choose("As time passes, the bar", "Fills")
  expect(previewed()).toMatchObject({ look: "bar", bar: "fill" })
  choose("Look", "Numbers")
  expect(screen.queryByRole("radiogroup", { name: "As time passes, the bar" })).toBeNull()
  expect(previewed()).not.toHaveProperty("bar")
  expect((await make()).details).not.toHaveProperty("bar")
})

describe("what is remembered", () => {
  it.each(["A length", "To a time"])("is everything but the title: %s", async (count) => {
    await open()
    type("Title", "A quiet title")
    choose("Look", "Bar")
    choose("As time passes, the bar", "Fills")
    choose("Count", count)
    if (count === "A length") {
      type("Minutes", "2")
      type("Seconds", "15")
    } else {
      type("Counts down to", "19:30")
      type("Starts", "12")
    }
    expect(JSON.stringify({ ...localStorage })).not.toContain("quiet")
    cleanup()
    await open()
    expect(box("Title").value).toBe("")
    expect((await make()).details).toEqual(count === "A length"
      ? { mode: "length", seconds: 135, look: "bar", bar: "fill", logoSize: "m" }
      : { mode: "time", seconds: 720, until: "19:30", look: "bar", bar: "fill", logoSize: "m" })
  })
})

it("shows no length that isn't there when it was left half typed", async () => {
  await open()
  type("Minutes", "1x")
  cleanup()
  await open()
  expect([box("Minutes").value, box("Seconds").value]).toEqual(["", ""])
})

it.each([
  ["mode", "Count"], ["seconds", "Length"], ["title", "Title"], ["look", "Look"], ["logoSize", "Logo size"],
])("shows the service's problem with %s there", async (name, label) => {
  service.replies["POST /jobs"] = refuses("Not like that.", { field: `details.${name}` })
  await open()
  await make()
  const place = document.querySelector<HTMLElement>(`[data-field="details.${name}"]`)!
  expect(place.textContent).toContain(label)
  expect(within(place).getByRole("alert").textContent).toBe("Not like that.")
  expect(place.contains(document.activeElement)).toBe(true)
})
