import { describe, expect, it } from "vitest"

import { choices, presetOf, settle, summary, type Need } from "@/lib/media/output"
import type { Output } from "@/lib/media/types"
import { evs, options, phone } from "./options"

const ident = (tracks: number): Need => ({ kind: "ident", tracks, toTime: false })
const clock: Need = { kind: "clock", tracks: 8, toTime: false }
const toTime: Need = { kind: "countdown", tracks: 8, toTime: true }

describe("settle", () => {
  it.each<[string, Output, Need]>([
    ["the EVS preset", evs, ident(8)],
    ["the Phone preset, whatever the tracks", phone, ident(8)],
    ["a timecode", { ...evs, tc: "10:00:00:00" }, clock],
    ["an explicit channel count that holds the tracks", { ...evs, channels: "8" }, ident(8)],
    ["one stream in a MOV", { ...evs, wrap: "mov", layout: "one" }, ident(8)],
    ["an exact rate", evs, toTime],
    ["an inexact rate with no time to reach", { ...phone, rate: "59.94p" }, clock],
  ])("leaves %s alone", (_, o, need) => {
    expect(settle(o, options, need)).toEqual(o)
  })

  it("moves to a codec that holds the tracks, keeping size, rate and file type", () => {
    expect(settle(evs, options, ident(12))).toEqual({ ...evs, codec: "dnxhd" })
  })

  it("moves the rate, not the size, and stays at the same frame count", () => {
    expect(settle({ ...evs, size: "720" }, options, ident(8))).toEqual({ ...evs, size: "720", rate: "50p" })
  })

  it("moves to an exact rate for a countdown to a time", () => {
    expect(settle({ ...phone, rate: "59.94p" }, options, toTime)).toEqual({ ...phone, rate: "60p" })
  })

  it("prefers keeping the codec to keeping the frame count", () => {
    const o = { ...evs, size: "720", rate: "59.94p" }
    expect(settle(o, options, toTime)).toEqual({ ...o, rate: "50p" })
  })

  it("changes the file type only when the codec doesn't come in it", () => {
    expect(settle({ ...evs, codec: "proreshq" }, options, ident(8))).toEqual({ ...evs, codec: "proreshq", wrap: "mov" })
  })

  it("splits the layout in an MXF", () => {
    expect(settle({ ...evs, layout: "one" }, options, ident(8)).layout).toBe("split")
  })

  it("moves the channels to the nearest count that works", () => {
    expect(settle({ ...evs, channels: "2" }, options, ident(4)).channels).toBe("auto")
    expect(settle({ ...evs, channels: "16" }, options, ident(4))).toEqual({ ...evs, channels: "8" })
    expect(settle({ ...evs, channels: "16" }, options, clock)).toEqual({ ...evs, channels: "8" })
  })

  it("starts from the first preset when the settings aren't ones it knows", () => {
    expect(settle({} as Output, options, ident(8))).toEqual(phone)
    expect(settle({ ...evs, codec: "old" }, options, ident(8))).toEqual(phone)
    expect(settle({ ...evs, bits: "8" }, options, ident(8))).toEqual(phone)
  })

  it("returns settings that need no more settling, whatever it is given", () => {
    const needs = [ident(1), ident(12), ident(16), clock, toTime]
    for (const size of options.sizes)
      for (const rate of options.rates)
        for (const codec of options.codecs)
          for (const wrap of ["mxf", "mov", "mp4"])
            for (const channels of ["auto", "2", "16"])
              for (const need of needs) {
                const o = settle({ ...evs, size: size.id, rate: rate.id, codec: codec.id, wrap, channels }, options, need)
                expect(settle(o, options, need)).toEqual(o)
                const c = choices(o, options, need)
                const picked = [
                  c.sizes.find((x) => x.value === o.size),
                  c.rates.find((x) => x.value === o.rate),
                  c.codecs.find((x) => x.value === o.codec),
                  c.wraps.find((x) => x.value === o.wrap),
                  ...c.channels.filter((x) => x.value === o.channels),
                ]
                expect(picked.map((x) => x?.disabled)).not.toContain(true)
                expect(picked).not.toContain(undefined)
              }
  })
})

describe("choices", () => {
  const off = (list: { value: string; disabled: boolean }[]) => list.filter((c) => c.disabled).map((c) => c.value)

  it("lists everything, with labels", () => {
    const c = choices(evs, options, ident(8))
    expect(c.sizes.map(({ value, label }) => ({ id: value, label }))).toEqual(options.sizes)
    expect(c.rates.map((r) => r.label)).toEqual(options.rates.map((r) => r.label))
    expect(c.codecs.map((r) => r.label)).toEqual(options.codecs.map((r) => r.label))
    expect(c.wraps.map((w) => [w.value, w.label])).toEqual([
      ["mp4", "MP4 (.mp4)"],
      ["mov", "QuickTime (.mov)"],
      ["mxf", "MXF (.mxf)"],
    ])
    expect(c.channels.map((r) => r.label)).toEqual(["Same as the tracks", "2", "4", "8", "16"])
  })

  it("rules out what the size and rate don't come in", () => {
    const c = choices(evs, options, ident(8))
    expect(off(c.sizes)).toEqual([])
    expect(off(c.rates)).toEqual([])
    expect(off(c.codecs)).toEqual(["h264"])
    expect(off(c.wraps)).toEqual(["mp4"])
    expect(off(choices({ ...evs, size: "720", rate: "50p" }, options, ident(8)).rates)).toEqual(["25p", "50i", "60p"])
  })

  it("rules out codecs and channel counts that can't hold the tracks", () => {
    expect(off(choices(evs, options, ident(8)).channels)).toEqual(["2", "4", "16"])
    expect(off(choices({ ...evs, codec: "dnxhd" }, options, ident(12)).codecs)).toEqual(["h264", "xdcam"])
    expect(off(choices({ ...evs, codec: "dnxhd" }, options, ident(12)).channels)).toEqual(["2", "4", "8"])
    expect(off(choices(evs, options, clock).channels)).toEqual(["16"])
  })

  it("keeps MP4 open to any number of tracks, with no channel choice", () => {
    const c = choices(phone, options, ident(16))
    expect(off(c.codecs)).toEqual(["xdcam"])
    expect(c.channels).toEqual([])
  })

  it("rules out inexact rates for a countdown to a time", () => {
    expect(off(choices(phone, options, toTime).rates)).toEqual(["59.94p"])
  })
})

describe("presetOf", () => {
  it("names the preset the settings match, timecode aside", () => {
    expect(presetOf(evs, options)).toBe("evs")
    expect(presetOf({ ...evs, tc: "10:00:00:00" }, options)).toBe("evs")
    expect(presetOf({ ...evs, bits: "16" }, options)).toBeNull()
  })

  it("ignores what an MP4 doesn't use", () => {
    expect(presetOf({ ...phone, channels: "auto", bits: "24", layout: "split" }, options)).toBe("phone")
    expect(presetOf({ ...phone, level: "-20" }, options)).toBeNull()
  })
})

describe("summary", () => {
  it("says the size, rate, codec and sound", () => {
    expect(summary(evs, options)).toBe("1080 50i, XDCAM HD422, every track")
    expect(summary({ ...evs, channels: "8" }, options)).toBe("1080 50i, XDCAM HD422, 8 channels")
    expect(summary(phone, options)).toBe("1080 50p, H.264, stereo mix")
  })
})
