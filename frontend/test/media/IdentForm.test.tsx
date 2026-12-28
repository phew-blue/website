// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { IdentForm } from "@/components/media/IdentForm"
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
  service.replies["POST /jobs"] = { id: "1", title: "Red", state: "waiting", request: {} }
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
  render(<MediaShell current="idents"><IdentForm /></MediaShell>)
  await settled()
}
const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const type = (label: string, value: string) => fireEvent.change(box(label), { target: { value } })
const choose = (group: string, name: string) =>
  fireEvent.click(within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name }))
const colour = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.getAttribute("aria-label"))
const make = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Make video" }))
  await settled()
  return service.sent("/jobs").at(-1)
}

describe("the form", () => {
  it("goes from the name to the file", async () => {
    await open()
    const labels = [
      "Name", "Say it as", "Audio tracks", "Colour", "Logo size", "Logo position", "File for", "File settings", "Make video",
    ]
    const text = document.body.textContent!
    const places = labels.map((label) => text.indexOf(label))
    expect(places).not.toContain(-1)
    expect(places).toEqual([...places].sort((a, b) => a - b))
    expect(screen.getByText("Only if the voice gets it wrong")).toBeTruthy()
  })

  it("sends exactly what is on screen", async () => {
    await open()
    type("Name", " Rouge ")
    type("Say it as", "Roozh")
    fireEvent.change(screen.getByRole("combobox", { name: "Audio tracks" }), { target: { value: "4" } })
    fireEvent.click(screen.getByRole("button", { name: "Gold" }))
    choose("Logo size", "Large")
    choose("Logo position", "Left")
    choose("File for", "EVS")
    expect(await make()).toEqual({
      kind: "ident",
      details: { name: "Rouge", say: "Roozh", tracks: 4, colour: "#ffd166", logoSize: "l", logoPos: "left" },
      output: evs,
    })
  })

  it("shows the preview and asks for the estimate of the same thing", async () => {
    await open()
    await browser.load()
    type("Name", "Red")
    const sent = { kind: "ident", details: { name: "Red", tracks: 8, colour: "#c92e2e", logoSize: "m", logoPos: "right" }, output: phone }
    expect(browser.clip.prepare).toHaveBeenLastCalledWith(sent)
    await act(() => vi.advanceTimersByTimeAsync(400))
    await settled()
    expect(service.sent("/estimate")).toEqual([sent])
    expect(await make()).toEqual(sent)
  })

  it("has no place for a logo that isn't there", async () => {
    await open()
    choose("Logo size", "None")
    expect(screen.queryByRole("radiogroup", { name: "Logo position" })).toBeNull()
    choose("Logo size", "Small")
    expect(screen.getByRole("radiogroup", { name: "Logo position" })).toBeTruthy()
  })
})

describe("the colour", () => {
  it("follows the name until one is picked, and again once the name changes", async () => {
    await open()
    type("Name", "Red")
    expect(colour()).toEqual(["Red"])
    fireEvent.click(screen.getByRole("button", { name: "Blue" }))
    expect(colour()).toEqual(["Blue"])
    type("Name", "Gold")
    expect(colour()).toEqual(["Gold"])
  })
})

it("forgets how to say a name when the name changes", async () => {
  await open()
  type("Name", "Rouge")
  type("Say it as", "Roozh")
  type("Name", "Rouge 2")
  expect(box("Say it as").value).toBe("")
})

describe("what is remembered", () => {
  it("is the form, with the name that the rest belongs to", async () => {
    await open()
    type("Name", "Rouge")
    type("Say it as", "Roozh")
    fireEvent.click(screen.getByRole("button", { name: "Gold" }))
    choose("Logo size", "Large")
    cleanup()
    await open()
    expect([box("Name").value, box("Say it as").value, colour()]).toEqual(["Rouge", "Roozh", ["Gold"]])
    expect(within(screen.getByRole("radiogroup", { name: "Logo size" })).getByRole<HTMLInputElement>("radio", { name: "Large" }).checked).toBe(true)
  })

  it.each(["{", "[]", '{"tracks":99,"colour":"#123456"}'])("may be nonsense: %s", async (kept) => {
    localStorage.setItem("media.ident", kept)
    await open()
    type("Name", "Red")
    expect((await make()).details).toEqual({ name: "Red", tracks: 8, colour: "#c92e2e", logoSize: "m", logoPos: "right" })
  })
})

describe("the name", () => {
  it("is A to begin with, so there is something to see, hear and make", async () => {
    await open()
    expect(box("Name").value).toBe("A")
    expect((await make()).details).toMatchObject({ name: "A" })
  })

  it("can be emptied, and is A again the next time", async () => {
    await open()
    type("Name", "")
    expect(box("Name").value).toBe("")
    cleanup()
    await open()
    expect(box("Name").value).toBe("A")
  })
})

describe("a problem", () => {
  it("is shown at its field, which gets the focus, and goes once it is put right", async () => {
    await open()
    type("Name", "")
    expect(await make()).toBeUndefined()
    const field = box("Name").closest<HTMLElement>("[data-field]")!
    expect(within(field).getByRole("alert").textContent).toBe("Type a name first.")
    expect(document.activeElement).toBe(box("Name"))
    type("Name", " ")
    expect(within(field).getByRole("alert")).toBeTruthy()
    type("Name", "R")
    expect(within(field).queryByRole("alert")).toBeNull()
    type("Name", "")
    expect(within(field).queryByRole("alert")).toBeNull()
  })

  it("is shown there by Play with sound too", async () => {
    await open()
    type("Name", "")
    fireEvent.click(screen.getByRole("button", { name: "Play with sound" }))
    expect(within(box("Name").closest<HTMLElement>("[data-field]")!).getByRole("alert").textContent).toBe("Type a name first.")
    expect(document.activeElement).toBe(box("Name"))
  })

  it.each([
    ["details.say", "Say it as"], ["details.tracks", "Audio tracks"], ["details.colour", "Colour"],
    ["details.logoSize", "Logo size"], ["details.logoPos", "Logo position"], ["output.tc", "Timecode starts at"],
  ])("can be the service's, with %s", async (name, label) => {
    service.replies["POST /jobs"] = refuses("Not like that.", { field: name })
    await open()
    type("Name", "Red")
    await make()
    const field = document.querySelector<HTMLElement>(`[data-field="${name}"]`)!
    expect(field.textContent).toContain(label)
    expect(within(field).getByRole("alert").textContent).toBe("Not like that.")
    expect(field.contains(document.activeElement)).toBe(true)
    expect(document.querySelector("details")!.open).toBe(name === "output.tc")
  })

  it("with the timecode opens the file settings and lands there", async () => {
    await open()
    type("Name", "Red")
    type("Timecode starts at", "10:00")
    expect(await make()).toBeUndefined()
    expect(document.querySelector("details")!.open).toBe(true)
    expect(document.activeElement).toBe(box("Timecode starts at"))
    expect(screen.getByRole("alert").textContent).toBe("Type the timecode like 10:00:00:00, with frames below 25.")
  })
})

it("keeps everything typed through a lost login", async () => {
  await open()
  type("Name", "Rouge")
  type("Say it as", "Roozh")
  service.all = "signed-out"
  await make()
  expect(screen.getByText("You've been signed out.")).toBeTruthy()
  service.all = undefined
  fireEvent(window, new Event("focus"))
  await settled()
  expect([box("Name").value, box("Say it as").value]).toEqual(["Rouge", "Roozh"])
  expect((await make()).details.say).toBe("Roozh")
})
