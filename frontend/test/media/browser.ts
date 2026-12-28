import { act, fireEvent } from "@testing-library/react"
import { vi } from "vitest"

/**
 * The parts of a browser that jsdom lacks and the media forms need: animation
 * frames, what is on screen, a taste for less motion, sound, and the drawing
 * page in its frame.
 */
export function fakeBrowser() {
  let waiting = new Map<number, FrameRequestCallback>()
  let ids = 0
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => {
    waiting.set(++ids, f)
    return ids
  })
  vi.stubGlobal("cancelAnimationFrame", (id: number) => void waiting.delete(id))

  let seen: ((entries: { isIntersecting: boolean }[]) => void) | undefined
  vi.stubGlobal("IntersectionObserver", class {
    constructor(tell: typeof seen) { seen = tell }
    observe() { seen?.([{ isIntersecting: true }]) }
    disconnect() {}
  })

  const motion = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal("matchMedia", () => motion)

  const sound = {
    paused: true,
    currentTime: 0,
    duration: NaN,
    /** The addresses it was told to play. */
    played: [] as string[],
    refuse: (_: Error) => {},
  }
  const media = window.HTMLMediaElement.prototype
  for (const key of ["paused", "currentTime", "duration"] as const) vi.spyOn(media, key, "get").mockImplementation(() => sound[key] as never)
  vi.spyOn(media, "play").mockImplementation(function (this: HTMLMediaElement) {
    sound.paused = false
    sound.played.push(this.getAttribute("src")!)
    return new Promise((_, no) => { sound.refuse = no })
  })
  vi.spyOn(media, "pause").mockImplementation(() => { sound.paused = true })
  vi.spyOn(media, "load").mockImplementation(() => {})
  const audio = () => document.querySelector("audio")!

  const clip = {
    ready: Promise.resolve() as Promise<unknown>,
    prepare: vi.fn((_: Record<string, unknown>): object => ({ frames: 100, fps: 25 })),
    show: vi.fn(),
    countdown: vi.fn((_: Record<string, unknown>) => {}),
  }
  const frame = () => document.querySelector("iframe")

  return {
    clip,
    frame,
    /** The frame has loaded a page with this window: the drawing page, unless told otherwise. */
    async load(contentWindow: () => unknown = () => ({ clip })) {
      Object.defineProperty(frame()!, "contentWindow", { configurable: true, get: contentWindow })
      await act(async () => { fireEvent.load(frame()!) })
    },
    /** The next animation frame, at this many milliseconds. */
    tick(at: number) {
      const now = waiting
      waiting = new Map()
      act(() => now.forEach((f) => f(at)))
    },
    animating: () => waiting.size > 0,
    onScreen: (is: boolean) => act(() => seen!([{ isIntersecting: is }])),
    lessMotion(is: boolean) {
      motion.matches = is
      act(() => void motion.dispatchEvent(new Event("change")))
    },
    hide(is: boolean) {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue(is ? "hidden" : "visible")
      act(() => void document.dispatchEvent(new Event("visibilitychange")))
    },
    sound: Object.assign(sound, {
      /** It has arrived and is heard. */
      starts(seconds: number) {
        sound.duration = seconds
        fireEvent.playing(audio())
      },
      ends() {
        sound.paused = true
        fireEvent.pause(audio())
        fireEvent.ended(audio())
      },
      async fails() {
        fireEvent.error(audio())
        await act(async () => sound.refuse(new DOMException("no", "NotSupportedError")))
      },
      src: () => audio().getAttribute("src"),
    }),
  }
}
