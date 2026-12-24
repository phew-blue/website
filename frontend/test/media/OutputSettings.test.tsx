// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { focusField, type Problem } from "@/components/media/field"
import { MediaShell } from "@/components/media/MediaShell"
import { OutputSettings, useOutput } from "@/components/media/OutputSettings"
import type { Need } from "@/lib/media/output"
import type { Output } from "@/lib/media/types"
import { evs, options, phone } from "./options"
import { fakeService, settled } from "./service"

beforeEach(() => {
  fakeService()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const ident = (tracks: number): Need => ({ kind: "ident", tracks, toTime: false })
const clock: Need = { kind: "clock", tracks: 0, toTime: false }
const toTime: Need = { kind: "countdown", tracks: 0, toTime: true }

/** What the form around it holds. */
let output: Output
function Form({ need, problem = null }: { need: Need; problem?: Problem | null }) {
  const [value, setValue] = useOutput(need.kind)
  output = value
  return <OutputSettings value={value} onChange={setValue} need={need} problem={problem} />
}
const page = (need: Need, problem?: Problem) => <MediaShell current="idents"><Form need={need} problem={problem} /></MediaShell>
async function open(need = ident(8), remembered?: Partial<Output>) {
  if (remembered) localStorage.setItem("media.output", JSON.stringify({ ...evs, ...remembered }))
  const { rerender } = render(page(need))
  await settled()
  return (next: Need, problem?: Problem) => rerender(page(next, problem))
}

const settings = () => document.querySelector("details")!
const pick = (label: string, value: string) => fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value } })
const preset = (name: string) => within(screen.getByRole("radiogroup", { name: "File for" })).getByRole<HTMLInputElement>("radio", { name })
const note = () => screen.queryByText(/^Changed to fit/)?.textContent

describe("the file", () => {
  it("is picked by what it is for", async () => {
    await open()
    expect(preset("Phone").checked).toBe(true)
    fireEvent.click(preset("EVS"))
    expect(output).toEqual(evs)
    expect(preset("EVS").checked).toBe(true)
    expect(note()).toBeUndefined()
    pick("Codec", "avci")
    expect([preset("Phone").checked, preset("EVS").checked]).toEqual([false, false])
  })

  it("keeps the timecode when what it is for changes", async () => {
    await open()
    fireEvent.change(screen.getByLabelText("Timecode starts at"), { target: { value: "10:00:00:00" } })
    fireEvent.click(preset("EVS"))
    expect(output).toEqual({ ...evs, tc: "10:00:00:00" })
  })

  it("has its settings folded away under a line that sums them up", async () => {
    await open(ident(8), {})
    expect(settings().open).toBe(false)
    const heading = settings().querySelector("summary")!
    expect(heading.textContent).toBe("File settings1080 50i, XDCAM HD422, every track")
    fireEvent.click(heading)
    expect(settings().open).toBe(true)
    fireEvent.click(heading)
    expect(settings().open).toBe(false)
  })
})

describe("the settings", () => {
  const off = (label: string) =>
    [...screen.getByRole<HTMLSelectElement>("combobox", { name: label }).options].filter((o) => o.disabled).map((o) => o.value)

  it("can't be picked where they don't exist", async () => {
    await open(ident(8), {})
    expect(off("Picture size")).toEqual([])
    expect(off("Codec")).toEqual(options.codecs.map((c) => c.id).filter((id) => !options.allowed["1080"]["50i"].includes(id)))
    expect(off("File type")).toEqual(["mp4"])
    expect(off("Audio channels")).toEqual(["2", "4", "16"])
  })

  it("change with one that rules them out, and one line says so until the next change", async () => {
    await open(ident(8), {})
    expect(note()).toBeUndefined()
    pick("Frame rate", "50p")
    expect(output).toEqual({ ...evs, rate: "50p", codec: "dnxhdhq" })
    expect(note()).toBe("Changed to fit: DNxHD 185 / 220")
    expect(screen.getByText(/^Changed to fit/).closest("[role=status]")).toBeTruthy()
    pick("Tone level", "-20")
    expect(note()).toBeUndefined()
  })

  it("change with what is asked of them from outside, like more tracks", async () => {
    const need = await open(ident(8), {})
    need(ident(12))
    expect(output.codec).not.toBe("xdcam")
    expect(note()).toMatch(/^Changed to fit: /)
    need(ident(11))
    expect(note()).toBeUndefined()
  })

  it("leave out sound choices for an MP4, which is always a stereo mix", async () => {
    await open()
    expect(screen.getAllByRole("combobox").map((s) => s.getAttribute("aria-label"))).toEqual(
      ["Picture size", "Frame rate", "Codec", "File type", "Tone level"])
  })

  it("offer a layout only where there is a choice", async () => {
    await open(ident(8), {})
    expect(screen.queryByRole("combobox", { name: "Audio layout" })).toBeNull()
    pick("File type", "mov")
    pick("Audio layout", "one")
    expect(output).toMatchObject({ wrap: "mov", layout: "one" })
    pick("File type", "mxf")
    expect(output).toMatchObject({ wrap: "mxf", layout: "split" })
    expect(note()).toBe("Changed to fit: an audio stream for each channel")
  })

  it("suit the other kinds as well", async () => {
    const need = await open(clock, {})
    expect(screen.getByLabelText("Programme starts at").getAttribute("placeholder")).toBe("10:00:00:00")
    need(toTime)
    expect(screen.queryByLabelText(/starts at/)).toBeNull()
    expect(screen.queryByRole("combobox", { name: "Tone level" })).toBeNull()
    expect(screen.getByText(/^23.98, 29.97 and 59.94 drift from the clock/)).toBeTruthy()
    expect(off("Frame rate")).toEqual(["59.94p", "59.94i", "29.97p", "23.98p"])
  })
})

describe("what is remembered", () => {
  it("is the last choice, for every kind of video, but the timecode only for its own", async () => {
    await open()
    fireEvent.click(preset("EVS"))
    fireEvent.change(screen.getByLabelText("Timecode starts at"), { target: { value: "09:00:00:00" } })
    cleanup()
    await open()
    expect(output).toEqual({ ...evs, tc: "09:00:00:00" })
    cleanup()
    await open(clock)
    expect(output).toEqual(evs)
  })

  it("is made to fit what the service offers now", async () => {
    await open(ident(8), { codec: "h264" })
    expect(options.allowed[output.size][output.rate]).toContain(output.codec)
    expect(note()).toMatch(/^Changed to fit: /)
  })

  it.each([["nothing", null], ["nonsense", "[1"], ["half of it", '{"size":"1080"}']])("is the first preset for %s", async (_, kept) => {
    if (kept) localStorage.setItem("media.output", kept)
    await open()
    expect(output).toEqual(phone)
    expect(note()).toBeUndefined()
  })
})

describe("a problem", () => {
  const FIELDS: [string, string][] = [
    ["output.size", "Picture size"], ["output.rate", "Frame rate"], ["output.codec", "Codec"], ["output.wrap", "File type"],
    ["output.channels", "Audio channels"], ["output.bits", "Audio bit depth"], ["output.level", "Tone level"],
    ["output.tc", "Timecode starts at"],
  ]
  it.each(FIELDS)("shows at %s, with the settings opened for it", async (field, label) => {
    const need = await open(ident(8), {})
    need(ident(8), { field, message: "Not like that." })
    expect(focusField(field)).toBe(true)
    expect(settings().open).toBe(true)
    const control = screen.getByLabelText(label, { selector: "input, select" })
    expect(document.activeElement).toBe(control)
    expect(within(control.closest<HTMLElement>("[data-field]")!).getByRole("alert").textContent).toBe("Not like that.")
    expect(document.getElementById(control.getAttribute("aria-describedby")!)!.textContent).toBe("Not like that.")
  })

  it("has nowhere to go for a field that isn't there", async () => {
    await open()
    expect(focusField("output.channels")).toBe(false)
    expect(focusField("kind")).toBe(false)
    expect(settings().open).toBe(false)
  })
})
