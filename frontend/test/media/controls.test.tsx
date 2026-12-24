// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Action, Choice, Pick } from "@/components/media/controls"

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

  it("Action: a button, or a link that looks like one", () => {
    const go = vi.fn()
    render(<><Action onClick={go}>Go</Action><Action asChild><a href="/x">Leave</a></Action></>)
    fireEvent.click(screen.getByRole("button", { name: "Go" }))
    expect(go).toHaveBeenCalled()
    expect(screen.getByRole("link", { name: "Leave" }).className).toContain("min-h-tap")
  })
})
