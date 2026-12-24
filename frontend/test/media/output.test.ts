import { describe, expect, it } from "vitest"

import { choices, fitted, presetOf, settle, summary, type Need } from "@/lib/media/output"
import type { Options, Output } from "@/lib/media/types"
import { evs, options, phone } from "./options"

const ident = (tracks: number): Need => ({ kind: "ident", tracks, toTime: false })
const clock: Need = { kind: "clock", tracks: 8, toTime: false }
const toTime: Need = { kind: "countdown", tracks: 8, toTime: true }

const codec = (id: string) => options.codecs.find((c) => c.id === id)!
const LEVELS = ["low", "standard", "high"]
const quality = (id: string) => LEVELS.indexOf(codec(id).quality!)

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
    expect(settle(evs, options, ident(12))).toEqual({ ...evs, codec: "dnxhdhq" })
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

  it.each<[string, Output, Need, Partial<Output>]>([
    ["EVS to 50p", { ...evs, rate: "50p" }, ident(8), { rate: "50p", codec: "dnxhdhq", wrap: "mxf" }],
    ["EVS to 24p", { ...evs, rate: "24p" }, ident(8), { rate: "24p", codec: "dnxhdhq", wrap: "mxf" }],
    ["EVS to 2160", { ...evs, size: "2160" }, ident(8), { size: "2160", rate: "50p", codec: "dnxhr", wrap: "mxf" }],
    ["XDCAM at 25p with 12 tracks", { ...evs, rate: "25p" }, ident(12), { rate: "25p", codec: "dnxhdhq", wrap: "mxf" }],
    ["XDCAM at 29.97p with 12 tracks", { ...evs, rate: "29.97p" }, ident(12), { rate: "29.97p", codec: "dnxhdhq", wrap: "mxf" }],
    ["DNxHD 185x to 29.97p", { ...evs, codec: "dnxhdx", rate: "29.97p" }, ident(8), { codec: "dnxhdhq", wrap: "mxf" }],
    ["Phone to 50i, which has no MP4", { ...phone, rate: "50i" }, ident(8), { rate: "50i", codec: "proreslt", wrap: "mov" }],
  ])("keeps the quality: %s", (_, o, need, expected) => {
    const settled = settle(o, options, need)
    expect(settled).toMatchObject(expected)
    expect(quality(settled.codec)).toBe(quality(o.codec))
  })

  describe("choosing another codec", () => {
    // One size and rate, where "now" is known but not allowed.
    const from = (...others: Partial<Options["codecs"][number]>[]): string => {
      const base = { label: "", group: null, wraps: ["mov"], maxChannels: 16 }
      const now = { ...base, id: "now", group: "G", quality: "standard" as const }
      const codecs = [now, ...others.map((c, i) => ({ ...base, id: String(i), ...c }))]
      const only = { ...options, codecs, allowed: { "1080": { "50p": others.map((_, i) => String(i)) } } }
      return settle({ ...phone, codec: "now", wrap: "mov" }, only, ident(8)).codec
    }

    it.each([
      ["never lower, even for the same file type", from({ quality: "low" }, { quality: "high", wraps: ["mxf"] }), "1"],
      ["then the same file type", from({ quality: "standard", wraps: ["mxf"] }, { quality: "high" }), "1"],
      ["then the nearest quality", from({ quality: "high", group: "G" }, { quality: "standard" }), "1"],
      ["then the same group", from({ quality: "standard" }, { quality: "standard", group: "G" }), "1"],
      ["then the order of the list", from({ quality: "standard" }, { quality: "standard" }), "0"],
      ["standard when it doesn't say", from({ quality: "low" }, { quality: "high" }, {}), "2"],
    ])("%s", (_, got, expected) => {
      expect(got).toBe(expected)
    })

    it("takes the highest when all are lower", () => {
      const lower = {
        ...options,
        allowed: { "1080": { "50p": ["dnxhd36", "proreslt"] } },
      }
      expect(settle({ ...evs, rate: "50p" }, lower, ident(8))).toMatchObject({ codec: "proreslt", wrap: "mov" })
    })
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
    // The timecode was typed, and doesn't depend on any of it.
    expect(settle({ ...evs, codec: "old", tc: "10:00:00:00" }, options, ident(8))).toEqual({ ...phone, tc: "10:00:00:00" })
  })

  // From every setting that can be made, change each field to every value.
  it.each<[string, Need]>([
    ["an ident of 1", ident(1)],
    ["an ident of 12", ident(12)],
    ["a clock", clock],
    ["a countdown to a time", toTime],
  ])("holds up to every single change: %s", (_, need) => {
    // Worked out here from the options alone, not by the code under test.
    const holds = (c: Options["codecs"][number], wrap: string) =>
      wrap === "mp4" || need.kind !== "ident" || need.tracks <= c.maxChannels!
    const codecsAt = (size: string, rate: string) =>
      options.rates.some((r) => r.id === rate && (r.exact || !need.toTime))
        ? options.codecs.filter((c) => options.allowed[size][rate]?.includes(c.id) && c.wraps.some((w) => holds(c, w)))
        : []
    const canMake = (o: Output) =>
      codecsAt(o.size, o.rate).some((c) => c.id === o.codec && c.wraps.includes(o.wrap) && holds(c, o.wrap)) &&
      (o.wrap !== "mxf" || o.layout === "split") &&
      (o.wrap === "mp4" ||
        o.channels === "auto" ||
        (Number(o.channels) <= codec(o.codec).maxChannels! && (need.kind !== "ident" || Number(o.channels) >= need.tracks)))

    const starts = options.sizes.flatMap(({ id: size }) =>
      options.rates.flatMap(({ id: rate }) =>
        codecsAt(size, rate).flatMap((c) =>
          c.wraps.flatMap((wrap) =>
            ["auto", "2", "4", "8", "16"].map((channels) => ({ ...evs, size, rate, codec: c.id, wrap, channels })),
          ),
        ),
      ),
    ).filter(canMake)
    expect(starts.length).toBeGreaterThan(100)

    const wrong: string[] = []
    const settled = new Map<string, Output>()
    for (const start of starts) {
      const offered = choices(start, options, need)
      for (const [field, list] of [
        ["size", offered.sizes], ["rate", offered.rates], ["codec", offered.codecs],
        ["wrap", offered.wraps], ["channels", offered.channels],
      ] as const) {
        for (const { value, disabled } of list) {
          const changed = { ...start, [field]: value }
          const key = Object.values(changed).join()
          const o = settled.get(key) ?? settle(changed, options, need)
          settled.set(key, o)
          const say = (what: string) => wrong.push(`${what}: ${JSON.stringify(changed)} -> ${JSON.stringify(o)}`)
          if (!canMake(o)) say("impossible")
          if (!disabled && o[field] !== value) say("undone")
          // A choice is open exactly when it can be had without moving a field above it.
          if (disabled && canMake(changed)) say("closed for nothing")
          if (
            quality(o.codec) < quality(changed.codec) &&
            codecsAt(o.size, o.rate).some((c) => quality(c.id) >= quality(changed.codec))
          ) say("lower quality")
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
    // Thousands of combinations: seconds of work on a busy machine.
  }, 60_000)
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
    expect(off(c.codecs)).toEqual(["h264", "dnxhd36", "dnxhrlb", "dnxhrsq", "dnxhr", "dnxhrhqx", "dnxhr444"])
    expect(off(c.wraps)).toEqual(["mp4"])
    expect(off(choices({ ...evs, size: "720", rate: "50p" }, options, ident(8)).rates)).toEqual(["50i", "59.94i"])
  })

  it("rules out codecs and channel counts that can't hold the tracks", () => {
    expect(off(choices(evs, options, ident(8)).channels)).toEqual(["2", "4", "16"])
    const at25p = { ...evs, rate: "25p", codec: "dnxhd" }
    expect(off(choices(at25p, options, ident(8)).codecs)).toEqual([])
    expect(off(choices(at25p, options, ident(12)).codecs)).toEqual(["xdcam"])
    expect(off(choices({ ...evs, codec: "dnxhd" }, options, ident(12)).channels)).toEqual(["2", "4", "8"])
    expect(off(choices(evs, options, clock).channels)).toEqual(["16"])
  })

  it("keeps MP4 open to any number of tracks, with no channel choice", () => {
    const c = choices(phone, options, ident(16))
    expect(off(c.codecs)).toEqual(["xdcam", "avci"])
    expect(c.channels).toEqual([])
  })

  it("rules out inexact rates for a countdown to a time", () => {
    expect(off(choices(phone, options, toTime).rates)).toEqual(["59.94p", "59.94i", "29.97p", "23.98p"])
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

describe("fitted", () => {
  it.each<[string, Partial<Output>, string]>([
    ["nothing", {}, ""],
    ["a rate and a codec", { rate: "50p", codec: "dnxhdhq" }, "Changed to fit: 50p, DNxHD 185 / 220"],
    ["a size and a file type", { size: "720", wrap: "mov" }, "Changed to fit: 720, QuickTime (.mov)"],
    ["the channels", { channels: "16" }, "Changed to fit: 16 channels"],
    ["channels that follow the tracks", { channels: "auto" }, "Changed to fit: a channel for every track"],
    ["the layout", { layout: "one" }, "Changed to fit: one audio stream"],
    ["the bits and the level", { bits: "16", level: "-20" }, "Changed to fit: 16-bit audio, tone at −20 dBFS"],
  ])("names %s", (_, change, line) => {
    const before = { ...evs, channels: change.channels ? "8" : "auto" }
    expect(fitted(before, { ...before, ...change }, options)).toBe(line)
  })
})

describe("the automatic channels", () => {
  it("say how many they are when there are no tracks to follow", () => {
    const auto = (need: Need) => choices(evs, options, need).channels[0].label
    expect([auto(ident(8)), auto(clock), auto(toTime)]).toEqual(["Same as the tracks", "Automatic (4)", "Automatic (2)"])
  })
})
