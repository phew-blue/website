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
const TEXTS = { "Programme ID": "ABC123", Title: "A quiet title", Episode: "1: Start", Version: "Clean", Part: "1 of 2" }
const typeAll = () => Object.entries(TEXTS).forEach(([label, value]) => type(label, value))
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
    expect(Object.keys(TEXTS).map((label) => box(label).value)).toEqual(["", "", "", "", ""])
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
