// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Action, Choice, Pick, Text } from "@/components/media/controls"
import { NumberText } from "@/components/media/NumberText"

const options = [{ value: "a", label: "First" }, { value: "b", label: "Second" }, { value: "c", label: "Third", disabled: true }]
afterEach(cleanup)

describe("the controls", () => {
  it("Choice: a visible label, and options that can be picked", () => {
    const pick = vi.fn()
    render(<Choice label="File for" value="a" options={options} onChange={pick} />)
    expect(screen.getByText("File for")).toBeTruthy()
    expect(screen.getByRole("radiogroup", { name: "File for" })).toBeTruthy()
    fireEvent.click(screen.getByRole("radio", { name: "Second" }))
    expect(pick).toHaveBeenCalledWith("b")
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Third" }).disabled).toBe(true)
  })

  it("Pick: a visible label that leads to the list", () => {
    const pick = vi.fn()
    render(<Pick label="Codec" value="a" options={options} onChange={pick} />)
    const list = screen.getByRole<HTMLSelectElement>("combobox", { name: "Codec" })
    expect((screen.getByText("Codec") as HTMLElement).closest("label")?.control).toBe(list)
    fireEvent.change(list, { target: { value: "b" } })
    expect(pick).toHaveBeenCalledWith("b")
  })

  it.each([
    ["Choice", Choice, "radiogroup"],
    ["Pick", Pick, "combobox"],
  ] as const)("%s: an error under it that is tied to it, until it is put right", (_, Control, role) => {
    const page = (error?: string) => <Control label="Codec" value="a" options={options} onChange={() => {}} error={error} />
    const { rerender } = render(page("Not that one."))
    const control = screen.getByRole(role, { name: "Codec" })
    const told = () => [control.getAttribute("aria-invalid"), control.getAttribute("aria-describedby")]
    expect(screen.getByRole("alert").textContent).toBe("Not that one.")
    expect(told()).toEqual(["true", screen.getByRole("alert").id])
    rerender(page())
    expect(told()).toEqual([null, null])
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("Action: a button, or a link that looks like one", () => {
    const go = vi.fn()
    render(<><Action onClick={go}>Go</Action><Action asChild><a href="/x">Leave</a></Action></>)
    fireEvent.click(screen.getByRole("button", { name: "Go" }))
    expect(go).toHaveBeenCalled()
    expect(screen.getByRole("link", { name: "Leave" }).className).toContain("min-h-tap")
  })

  it("Text: a visible label, with the help and the error tied to the box", () => {
    const typed = vi.fn()
    render(<Text label="Name" help="Up to you" error="Type a name first." value="" onChange={typed} />)
    const box = screen.getByLabelText<HTMLInputElement>("Name")
    fireEvent.change(box, { target: { value: "R" } })
    expect(typed).toHaveBeenCalledWith("R")
    expect(box.getAttribute("aria-invalid")).toBe("true")
    const described = box.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)!.textContent)
    expect(described).toEqual(["Up to you", "Type a name first."])
  })

  it("NumberText: takes whatever is typed as it is, on a number keyboard", () => {
    const typed = vi.fn()
    render(<NumberText label="Length" value="3" onChange={typed} suffix="seconds" error="Between 10 and 60 seconds." />)
    const box = screen.getByLabelText<HTMLInputElement>("Length")
    expect([box.type, box.inputMode, box.value]).toEqual(["text", "numeric", "3"])
    expect(screen.getByText("seconds")).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toBe("Between 10 and 60 seconds.")
    for (const value of ["", "0", "300", "3x"]) {
      fireEvent.change(box, { target: { value } })
      expect(typed).toHaveBeenLastCalledWith(value)
    }
  })
})
