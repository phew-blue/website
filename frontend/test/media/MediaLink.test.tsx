// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Navigation } from "@/components/Navigation"

const fetched = vi.fn<typeof fetch>()
const link = () => screen.queryByRole("link", { name: "Media" })
/** Until the answer is in and React has had time to act on it. */
const answered = async () => {
  await waitFor(() => expect(fetched).toHaveBeenCalled())
  await new Promise((resolve) => setTimeout(resolve))
}

const uncaught = vi.fn()
beforeEach(() => {
  fetched.mockReset()
  uncaught.mockReset()
  vi.stubGlobal("fetch", fetched)
  process.on("unhandledRejection", uncaught)
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  process.off("unhandledRejection", uncaught)
})

describe("the menu's Media item", () => {
  it("isn't in a page's HTML, nor asked about, on a device that never used the section", async () => {
    expect(renderToStaticMarkup(<Navigation current="/blog" />)).not.toMatch(/media/i)
    render(<Navigation current="/blog" />)
    await new Promise((resolve) => setTimeout(resolve))
    expect(link()).toBeNull()
    expect(fetched).not.toHaveBeenCalled()
  })

  it("shows on a device that has, once the service knows the visitor", async () => {
    localStorage.setItem("media.device", "true")
    fetched.mockResolvedValue(Response.json({ user: "sam" }))
    render(<Navigation />)
    expect(link()).toBeNull()
    expect((await screen.findByRole("link", { name: "Media" })).getAttribute("href")).toBe("/media/idents/")
    expect(screen.getAllByRole("link").map((l) => l.textContent).slice(1)).toEqual(["Software", "Blog", "Media", "Contact"])
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(fetched).toHaveBeenCalledWith("/media/api/v1/me", { redirect: "manual" })
  })

  it.each<[string, () => Promise<Response>]>([
    ["a lost login", async () => new Response("", { status: 401 })],
    // What a redirect that isn't followed looks like: no status.
    ["a redirect to the login", async () => Response.error()],
    ["no section", async () => Response.json({ message: "not found" }, { status: 404 })],
    ["no service", async () => new Response("", { status: 503 })],
    ["no network", async () => { throw new TypeError("Failed to fetch") }],
  ])("stays hidden with %s", async (_, answer) => {
    localStorage.setItem("media.device", "true")
    fetched.mockImplementation(answer)
    render(<Navigation />)
    await answered()
    expect(link()).toBeNull()
    expect(uncaught).not.toHaveBeenCalled()
  })

  it("shows at once on the next page of the visit, and still asks", async () => {
    localStorage.setItem("media.device", "true")
    fetched.mockImplementation(async () => Response.json({ user: "sam" }))
    render(<Navigation />)
    await screen.findByRole("link", { name: "Media" })
    cleanup()
    fetched.mockReset()
    fetched.mockReturnValue(new Promise(() => {}))
    render(<Navigation />)
    expect(link()).toBeTruthy()
    expect(fetched).toHaveBeenCalledTimes(1)
  })

  it("goes at the first no, and stays gone on the next page", async () => {
    localStorage.setItem("media.device", "true")
    fetched.mockResolvedValueOnce(Response.json({ user: "sam" }))
    render(<Navigation />)
    await screen.findByRole("link", { name: "Media" })
    cleanup()
    fetched.mockImplementation(async () => new Response("", { status: 401 }))
    render(<Navigation />)
    await waitFor(() => expect(link()).toBeNull())
    cleanup()
    render(<Navigation />)
    expect(link()).toBeNull()
  })

  it("stays while there is no network, which is no answer", async () => {
    localStorage.setItem("media.device", "true")
    fetched.mockResolvedValueOnce(Response.json({ user: "sam" }))
    render(<Navigation />)
    await screen.findByRole("link", { name: "Media" })
    cleanup()
    fetched.mockReset()
    fetched.mockRejectedValue(new TypeError("Failed to fetch"))
    render(<Navigation />)
    await answered()
    expect(link()).toBeTruthy()
  })

  it("stays hidden when the device keeps nothing", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked") })
    render(<Navigation />)
    await new Promise((resolve) => setTimeout(resolve))
    expect(link()).toBeNull()
    expect(fetched).not.toHaveBeenCalled()
  })

  it("is in the HTML of the section's own pages, without asking", async () => {
    const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Navigation current="/media" />) }} />)
    expect(link()?.getAttribute("aria-current")).toBe("page")
    expect(container.querySelectorAll("[aria-current]")).toHaveLength(1)
    cleanup()
    localStorage.setItem("media.device", "true")
    render(<Navigation current="/media" />)
    await new Promise((resolve) => setTimeout(resolve))
    expect(screen.getAllByRole("link", { name: "Media" })).toHaveLength(1)
    expect(fetched).not.toHaveBeenCalled()
  })
})
