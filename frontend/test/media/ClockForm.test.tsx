// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ClockForm } from "@/components/media/ClockForm"
import { MediaShell } from "@/components/media/MediaShell"
import { fakeBrowser } from "./browser"
import { evs, phone } from "./options"
import { fakeService, refuses, settled } from "./service"

let service: ReturnType<typeof fakeService>
let browser: ReturnType<typeof fakeBrowser>
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  service = fakeService()
  service.replies["POST /estimate"] = { bytes: 135e6, seconds: 60, warn: false, fits: true, startAt: null }
  service.replies["POST /jobs"] = { id: "1", title: "Show", state: "waiting", request: {} }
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
  render(<MediaShell current="clock"><ClockForm /></MediaShell>)
  await settled()
}
const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const type = (label: string, value: string) => fireEvent.change(box(label), { target: { value } })
const tick = (label: string) => fireEvent.click(screen.getByRole("checkbox", { name: label }))
const choose = (group: string, name: string) =>
  fireEvent.click(within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name }))
const make = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Make video" }))
  await settled()
  return service.sent("/jobs").at(-1)
}

const BARS = "Start with bars and tone"
const FLASH = "Sync flash and beep before the programme"
const TEXTS = { "Programme ID": "ABC123", Title: "A quiet title", Episode: "1: Start", Version: "Clean" }
const typeAll = () => Object.entries(TEXTS).forEach(([label, value]) => type(label, value))
/** The two boxes of Part, of which the first can be gone. */
const part = () => screen.queryByRole<HTMLInputElement>("textbox", { name: "Part" })
const parts = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Number of parts" })
const typePart = (one: string | null, all: string) => {
  if (one !== null) fireEvent.change(part()!, { target: { value: one } })
  fireEvent.change(parts(), { target: { value: all } })
}
const partGroup = () => screen.getByRole("group", { name: "Part" })
const plain = { seconds: 30, bars: false, flash: true, logoSize: "m", logoPos: "below" }

describe("the form", () => {
  it("goes from the length to the file", async () => {
    await open()
    const labels = [
      "Length", "seconds, 10 to 60", BARS, FLASH, "Programme ID", "Title", "Episode", "Version", "Part",
      "Empty lines are left off the clock.", "Logo size", "Logo position", "File for", "File settings", "Programme starts at", "Make video",
    ]
    const text = document.querySelector("[data-field]")!.parentElement!.textContent!
    const places = labels.map((label) => text.indexOf(label))
    expect(places).not.toContain(-1)
    expect(places).toEqual([...places].sort((a, b) => a - b))
    expect(screen.getByRole("button", { name: "Play with sound" })).toBeTruthy()
  })

  it("can be made as it is, with nothing typed", async () => {
    await open()
    expect(await make()).toEqual({ kind: "clock", details: plain, output: phone })
  })

  it("sends exactly what is on screen, and previews the same", async () => {
    await open()
    await browser.load()
    type("Length", "20")
    tick(BARS)
    type("Length of the bars", "45")
    tick(FLASH)
    typeAll()
    typePart("1", "2")
    choose("Logo size", "Large")
    choose("Logo position", "Above the text")
    choose("File for", "EVS")
    type("Programme starts at", "09:59:30:00")
    const sent = {
      kind: "clock",
      details: {
        seconds: 20, bars: true, barsSeconds: 45, flash: false, logoSize: "l", logoPos: "above",
        id: "ABC123", title: "A quiet title", episode: "1: Start", version: "Clean", part: "1 of 2",
      },
      output: { ...evs, tc: "09:59:30:00" },
    }
    expect(browser.clip.prepare).toHaveBeenLastCalledWith(sent)
    expect(await make()).toEqual(sent)
  })

  it("has no place for a logo that isn't there", async () => {
    await open()
    choose("Logo size", "None")
    expect(screen.queryByRole("radiogroup", { name: "Logo position" })).toBeNull()
  })
})

describe("the bars", () => {
  it("are 20 seconds to begin with, as delivery specs ask, and can be any length the service offers", async () => {
    await open()
    expect(screen.queryByLabelText("Length of the bars")).toBeNull()
    tick(BARS)
    expect(box("Length of the bars").value).toBe("20")
    expect(document.querySelector('[data-field="details.barsSeconds"]')!.textContent).toContain("seconds, 5 to 120")
    expect((await make()).details).toEqual({ ...plain, bars: true, barsSeconds: 20 })
  })

  it.each(["4", "121", "", "2x"])("can't be %j seconds long, but only while there are any", async (length) => {
    await open()
    tick(BARS)
    type("Length of the bars", length)
    expect(await make()).toBeUndefined()
    const field = document.querySelector<HTMLElement>('[data-field="details.barsSeconds"]')!
    expect(within(field).getByRole("alert").textContent).toBe("Between 5 and 120 seconds.")
    expect(document.activeElement).toBe(box("Length of the bars"))
    tick(BARS)
    expect((await make()).details).toEqual(plain)
  })
})

describe("the part", () => {
  const drawn = () => browser.clip.prepare.mock.lastCall![0]
  const withPart = (line: string) => ({ kind: "clock", details: { ...plain, part: line }, output: phone })
  const only = { kind: "clock", details: plain, output: phone }
  const makeAll = () => screen.queryByRole<HTMLInputElement>("checkbox", { name: /^Make all/ })
  const button = (name: string) => screen.getByRole("button", { name })
  const makeSet = async (name = "Make 3 videos") => {
    fireEvent.click(button(name))
    await settled()
    return service.sent("/sets").at(-1)
  }
  const wrong = () => within(partGroup().closest<HTMLElement>("[data-field]")!).getByRole("alert").textContent
  const invalid = () => within(partGroup()).getAllByRole("textbox").filter((b) => b.getAttribute("aria-invalid")).map((b) => b.getAttribute("aria-label"))

  it("is two number boxes on one line, in one group", async () => {
    await open()
    expect(within(partGroup()).getAllByRole("textbox")).toEqual([part(), parts()])
    for (const one of [part()!, parts()]) expect([one.inputMode, one.className.includes("min-h-tap")]).toEqual(["numeric", true])
    expect(partGroup().textContent).toContain("Partof")
    expect(partGroup().getAttribute("aria-describedby")).toBe(screen.getByText("Empty lines are left off the clock.").id)
  })

  it.each([
    ["1", "", "Fill in both boxes.", "Number of parts"],
    ["", "3", "Fill in both boxes.", "Part"],
    ["4", "3", "There are only 3 parts.", "Part"],
    ["0", "3", "Between 1 and 20 parts.", "Part"],
    ["1", "21", "Between 1 and 20 parts.", "Number of parts"],
  ])("%j of %j is refused there, at the box that is wrong, and nothing is sent", async (one, all, message, at) => {
    await open()
    typePart(one, all)
    expect(await make()).toBeUndefined()
    expect(wrong()).toBe(message)
    expect(invalid()).toEqual([at])
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: at }))
    expect(document.activeElement!.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
    typePart("1", "3")
    expect(screen.queryByRole("alert")).toBeNull()
    expect((await make()).details).toEqual({ ...plain, part: "1 of 3" })
  })

  it("has its message changed with what is typed", async () => {
    await open()
    typePart("", "3")
    await make()
    typePart("5", "3")
    expect(wrong()).toBe("There are only 3 parts.")
  })

  it("is drawn once both boxes are right, and the picture is good on the way there", async () => {
    await open()
    await browser.load()
    typePart("1", "")
    expect(drawn()).toEqual(only)
    typePart("1", "3")
    expect(drawn()).toEqual(withPart("1 of 3"))
    typePart("4", "3")
    expect(drawn()).toEqual(only)
  })

  it("doesn't keep the sound from playing while it is wrong", async () => {
    await open()
    typePart("1", "")
    fireEvent.click(button("Play with sound"))
    expect(browser.sound.played).toHaveLength(1)
  })

  it("can be all of them, from two", async () => {
    await open()
    await browser.load()
    for (const none of ["", "1", "0", "x"]) {
      typePart("1", none)
      expect(makeAll()).toBeNull()
    }
    typePart("2", "3")
    tick("Make all 3 parts")
    expect(part()).toBeNull()
    expect(partGroup().textContent).toContain("Partparts")
    expect(drawn()).toEqual(withPart("1 of 3"))
    vi.advanceTimersByTime(400)
    expect(service.sent("/estimate").at(-1)).toEqual({ ...only, parts: 3 })
    service.replies["POST /sets"] = { id: "s", jobs: [1, 2, 3].map((n) => ({ id: `p${n}`, title: "Clock", state: "waiting", request: {} })) }
    expect(await makeSet()).toEqual({ ...only, parts: 3 })
    expect(service.sent("/jobs")).toEqual([])

    typePart(null, "12")
    expect([makeAll()!.checked, button("Make 12 videos")]).toEqual([true, expect.anything()])
    tick("Make all 12 parts")
    expect(part()!.value).toBe("2")
    expect(button("Make video")).toBeTruthy()
  })

  it("is for one video while there are fewer than two, without losing the box or the tick", async () => {
    await open()
    typePart("", "3")
    tick("Make all 3 parts")
    const box = parts()
    box.focus()
    typePart(null, "1")
    expect([part()!.value, makeAll()]).toEqual(["", null])
    expect(button("Make video")).toBeTruthy()
    typePart(null, "12")
    expect(makeAll()!.checked).toBe(true)
    expect([parts(), document.activeElement]).toEqual([box, box])
  })

  it.each(["21", "999999999999999999999"])("can't be more than the service makes at once, nor is promised: %s", async (many) => {
    await open()
    typePart(null, many)
    tick("Make all parts")
    expect(await makeSet("Make video")).toBeUndefined()
    expect(wrong()).toBe("Between 1 and 20 parts.")
    expect(document.activeElement).toBe(parts())
  })

  it("shows what the service says of the parts", async () => {
    service.replies["POST /sets"] = refuses("Not that many.", { field: "parts" })
    await open()
    typePart(null, "3")
    tick("Make all 3 parts")
    await makeSet()
    expect(wrong()).toBe("Not that many.")
    expect(document.activeElement).toBe(parts())
  })

  it("is forgotten on a reload, and what an older page remembered is ignored", async () => {
    await open()
    typePart(null, "3")
    tick("Make all 3 parts")
    const kept = JSON.parse(localStorage.getItem("media.clock")!)
    expect(["part", "parts", "allParts"].filter((key) => key in kept)).toEqual([])
    cleanup()
    localStorage.setItem("media.clock", JSON.stringify({ ...kept, seconds: 45, part: "1 of 2" }))
    await open()
    expect([part()!.value, parts().value, makeAll()]).toEqual(["", "", null])
    expect((await make()).details).toEqual({ ...plain, seconds: 45 })
  })
})

describe("what is typed", () => {
  it("is gone after a reload, while the choices stay", async () => {
    await open()
    typeAll()
    type("Length", "45")
    tick(BARS)
    type("Length of the bars", "30")
    tick(FLASH)
    choose("Logo size", "Small")
    choose("Logo position", "Above the text")
    cleanup()
    await open()
    expect(Object.keys(TEXTS).map((label) => box(label).value)).toEqual(["", "", "", ""])
    expect((await make()).details).toEqual({ seconds: 45, bars: true, barsSeconds: 30, flash: false, logoSize: "s", logoPos: "above" })
  })

  it("is nowhere but in what is sent to be made", async () => {
    const said = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}))
    await open()
    await browser.load()
    typeAll()
    fireEvent.click(screen.getByRole("button", { name: "Play with sound" }))
    await make()
    service.all = "down"
    await make()
    const kept = [
      ...Object.values({ ...localStorage }), ...Object.values({ ...sessionStorage }), location.href, document.title,
      ...service.fetch.mock.calls.map(([url]) => url), ...said.flatMap((s) => s.mock.calls.flat().map(String)),
      ...browser.sound.played.map((url) => Buffer.from(url.split("spec=")[1], "base64url").toString()),
    ].join("\n")
    expect(browser.sound.played).toHaveLength(1)
    for (const text of Object.values(TEXTS)) expect(kept).not.toContain(text)
  })
})

describe("a problem", () => {
  it.each(["", "9", "61", "half"])("with the length is shown there: %j", async (length) => {
    await open()
    type("Length", length)
    expect(await make()).toBeUndefined()
    expect(box("Length").closest("[data-field]")!.querySelector("[role=alert]")!.textContent).toBe("Between 10 and 60 seconds.")
    expect(document.activeElement).toBe(box("Length"))
    // As typed, for the owner to put right.
    expect(box("Length").value).toBe(length)
  })

  it.each([
    ["seconds", "Length"], ["bars", BARS], ["flash", FLASH], ["id", "Programme ID"], ["title", "Title"], ["episode", "Episode"],
    ["version", "Version"], ["part", "Part"], ["logoSize", "Logo size"], ["logoPos", "Logo position"],
  ])("can be the service's, with %s", async (name, label) => {
    service.replies["POST /jobs"] = refuses("Not like that.", { field: `details.${name}` })
    await open()
    await make()
    const field = document.querySelector<HTMLElement>(`[data-field="details.${name}"]`)!
    expect(field.textContent).toContain(label)
    expect(within(field).getByRole("alert").textContent).toBe("Not like that.")
    expect(field.contains(document.activeElement)).toBe(true)
  })
})

it("keeps everything typed through a lost login", async () => {
  await open()
  typeAll()
  service.all = "signed-out"
  await make()
  service.all = undefined
  fireEvent(window, new Event("focus"))
  await settled()
  expect((await make()).details).toMatchObject({ id: "ABC123", title: "A quiet title" })
})
