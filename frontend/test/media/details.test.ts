import { describe, expect, it } from "vitest"

import { autoColour, check, defaults, soundSpec, toDraw, toRequest, type Forms } from "@/lib/media/details"
import type { JobRequest, Kind } from "@/lib/media/types"
import { evs, options } from "./options"

const ident = (form: Partial<Forms["ident"]> = {}, output = evs) =>
  toRequest("ident", { ...defaults("ident"), name: "Red", ...form }, output)
const clock = (form: Partial<Forms["clock"]> = {}, output = evs) =>
  toRequest("clock", { ...defaults("clock"), ...form }, output)
const countdown = (form: Partial<Forms["countdown"]> = {}, output = evs) =>
  toRequest("countdown", { ...defaults("countdown"), ...form }, output)

const hex = (id: string) => options.colours.find((c) => c.id === id)!.hex

describe("autoColour", () => {
  it.each([
    ["Red", "Red"],
    ["the red one", "Red"],
    ["Yellow 2", "Gold"],
    ["CAM A", "Blue"],
    ["cam 1 b", "Gold"],
    ["Cam C", "Coral"],
    ["42", "Blue"],
    ["", "Blue"],
  ])("%s", (name, id) => {
    expect(autoColour(name, options.colours)).toBe(hex(id))
  })

  it("falls back to the first when the colour isn't in the list", () => {
    expect(autoColour("Purple", options.colours)).toBe(hex("Red"))
    expect(autoColour("CAM D", options.colours)).toBe(hex("Red"))
    expect(autoColour("constructor", options.colours)).toBe(hex("Red"))
  })
})

describe("defaults", () => {
  it("make requests that pass, once an ident has a name", () => {
    expect(check(ident(), options)).toBeNull()
    expect(check(clock(), options)).toBeNull()
    expect(check(countdown(), options)).toBeNull()
  })

  it("are a fresh copy each time", () => {
    defaults("ident").name = "changed"
    expect(defaults("ident").name).toBe("A")
  })
})

describe("check", () => {
  it("asks for a name", () => {
    const missing = { field: "details.name", message: "Type a name first." }
    expect(check(ident({ name: "" }), options)).toEqual(missing)
    expect(check(ident({ name: "  " }), options)).toEqual(missing)
  })

  it.each<[string, JobRequest, string]>([
    ["a clock of 9 s", clock({ seconds: 9 }), "details.seconds"],
    ["a clock of 61 s", clock({ seconds: 61 }), "details.seconds"],
    ["a clock on the way from 3 to 30", clock({ seconds: "3" }), "details.seconds"],
    ["an empty length", clock({ seconds: "" }), "details.seconds"],
    ["half a second", clock({ seconds: "30.5" }), "details.seconds"],
    ["words for a length", clock({ seconds: "ten" }), "details.seconds"],
    ["a countdown of 4 s", countdown({ seconds: 4 }), "details.seconds"],
    ["a countdown of 3601 s", countdown({ seconds: 3601 }), "details.seconds"],
    ["no time to reach", countdown({ mode: "time", until: "" }), "details.until"],
    ["half a time", countdown({ mode: "time", until: "19:3" }), "details.until"],
    ["a time past midnight", countdown({ mode: "time", until: "24:00" }), "details.until"],
    ["no tracks", ident({ tracks: 0 }), "details.tracks"],
    ["17 tracks", ident({ tracks: 17 }), "details.tracks"],
    ["a long name", ident({ name: "x".repeat(25) }), "details.name"],
    ["a long pronunciation", ident({ say: "x".repeat(61) }), "details.say"],
    ["a long ID", clock({ id: "x".repeat(41) }), "details.id"],
    ["a long title", clock({ title: "x".repeat(81) }), "details.title"],
    ["a long episode", clock({ episode: "x".repeat(81) }), "details.episode"],
    ["a long version", clock({ version: "x".repeat(61) }), "details.version"],
    ["a long countdown title", countdown({ title: "x".repeat(81) }), "details.title"],
  ])("refuses %s", (_, req, field) => {
    const problem = check(req, options)
    expect(problem?.field).toBe(field)
    expect(problem?.message).toMatch(/^[A-Z].*\.$/)
  })

  it.each<[string, JobRequest]>([
    ["the shortest and longest names", ident({ name: "x".repeat(24), say: "x".repeat(60), tracks: 16 })],
    ["10 s", clock({ seconds: "10" })],
    ["60 s", clock({ seconds: 60, title: "x".repeat(80) })],
    ["5 s", countdown({ seconds: 5 })],
    ["an hour, to midnight", countdown({ mode: "time", until: "00:00", seconds: 3600 })],
  ])("lets through %s", (_, req) => {
    expect(check(req, options)).toBeNull()
  })

  it("counts characters, once the spaces at both ends are gone", () => {
    expect(check(ident({ name: "🔴".repeat(24) }), options)).toBeNull()
    expect(check(ident({ name: "🔴".repeat(25) }), options)?.field).toBe("details.name")
    const padded = `  ${"x".repeat(24)}  `
    expect(ident({ name: padded }).details).toHaveProperty("name", "x".repeat(24))
    expect(check(ident({ name: padded }), options)).toBeNull()
    // A request that wasn't made by toRequest is read the same way.
    const sent = (name: string): JobRequest => ({ kind: "ident", details: { name }, output: evs })
    expect(check(sent(padded), options)).toBeNull()
    expect(check(sent("   "), options)?.message).toBe("Type a name first.")
  })

  it("says one minute in the singular", () => {
    const one = { ...options, limits: { ...options.limits, countdownSeconds: [5, 60] as [number, number] } }
    expect(check(countdown({ seconds: 4 }), one)?.message).toBe("Make it between 5 seconds and 1 minute.")
  })

  it("takes its limits from the options", () => {
    const tighter = { ...options, limits: { ...options.limits, clockSeconds: [10, 20] as [number, number] } }
    expect(check(clock({ seconds: 30 }), tighter)).toEqual({ field: "details.seconds", message: "Between 10 and 20 seconds." })
    expect(check(countdown({ seconds: 4 }), options)?.message).toBe("Make it between 5 seconds and 60 minutes.")
    // The box for that one takes whole minutes.
    const before = { mode: "time", until: "19:30", seconds: 0 } as const
    expect(check(countdown(before), options)?.message).toBe("Type a whole number of minutes, from 1 to 60.")
    const other = { ...options, limits: { ...options.limits, countdownSeconds: [90, 630] as [number, number] } }
    expect(check(countdown(before), other)?.message).toBe("Type a whole number of minutes, from 2 to 10.")
  })

  it("wants a timecode with frames the rate has", () => {
    const tc = (v: string, rate = "50i") => check(clock({}, { ...evs, rate, tc: v }), options)
    expect(tc("10:00:00:00")).toBeNull()
    expect(tc("23:59:59:24")).toBeNull()
    expect(tc("")).toBeNull()
    expect(tc("10:00:00:29", "60p")).toBeNull()
    expect(tc("10:00:00:25")).toEqual({
      field: "output.tc",
      message: "Type the timecode like 10:00:00:00, with frames below 25.",
    })
    for (const bad of ["10:00:00", "24:00:00:00", "10:60:00:00", "10:00:60:00", "1:00:00:00", "ten"]) {
      expect(tc(bad)?.field, bad).toBe("output.tc")
    }
  })
})

describe("the parts of a programme", () => {
  const at = (part: string, parts: string, allParts = false) => clock({ part, parts, allParts })
  const between = "Between 1 and 20 parts."

  it.each([
    ["1", "", "Fill in both boxes."],
    ["", "3", "Fill in both boxes."],
    [" ", "3", "Fill in both boxes."],
    ["4", "3", "There are only 3 parts."],
    ["99", "3", "There are only 3 parts."],
    ["2", "1", "There is only 1 part."],
    ["0", "3", between],
    ["0", "0", between],
    ["1", "0", between],
    ["1", "21", between],
    ["25", "25", between],
    ["x", "3", between],
    ["1", "3x", between],
    ["1.5", "3", between],
    ["1 of 2", "3", between],
  ])("%j of %j is refused", (part, parts, message) => {
    expect(check(at(part, parts), options)).toEqual({ field: "details.part", message })
  })

  it.each([["1", "1", "1 of 1"], [" 2 ", "3", "2 of 3"], ["01", "20", "1 of 20"], ["20", "20", "20 of 20"]])(
    "%j of %j is sent", (part, parts, line) => {
      const request = at(part, parts)
      expect(request.details).toHaveProperty("part", line)
      expect(request).not.toHaveProperty("parts")
      expect(check(request, options)).toBeNull()
      expect(toDraw(request, options)).toEqual(request)
    })

  it("are left out with both boxes empty", () => {
    for (const allParts of [false, true]) {
      expect(at("", " ", allParts).details).not.toHaveProperty("part")
      expect(at("", "", allParts)).not.toHaveProperty("parts")
    }
  })

  it("can all be asked for, from two", () => {
    const { details, ...rest } = at("", "3", true)
    expect(rest).toEqual({ kind: "clock", output: evs, parts: 3 })
    expect(details).not.toHaveProperty("part")
    // What the first box still holds doesn't matter.
    expect(at("9", "3", true)).toEqual(at("", "3", true))
    expect(check(at("", "20", true), options)).toBeNull()
    expect(check(at("", "21", true), options)).toEqual({ field: "parts", message: between })
    expect(at("1", "1", true)).toEqual(at("1", "1"))
    expect(at("1", "x", true)).toEqual(at("1", "x"))
  })

  it("take their limit from the options", () => {
    const fewer = { ...options, limits: { ...options.limits, parts: [1, 4] as [number, number] } }
    expect(check(at("1", "5"), fewer)?.message).toBe("Between 1 and 4 parts.")
    expect(check(at("", "5", true), fewer)?.message).toBe("Between 1 and 4 parts.")
  })

  it("are drawn as the first of a set, and not at all while half typed", () => {
    const none = at("", "")
    const drawn = (part: string, parts: string, all = false) => toDraw(at(part, parts, all), options)
    expect(drawn("", "3", true)).toEqual({ ...none, details: { ...none.details, part: "1 of 3" } })
    for (const [part, parts] of [["1", ""], ["", "3"], ["4", "3"], ["x".repeat(50), "3"]]) expect(drawn(part, parts)).toEqual(none)
    expect(drawn("", "21", true)).toEqual(none)
    expect(toDraw(ident(), options)).toEqual(ident())
  })
})

describe("toRequest", () => {
  it("sends an ident", () => {
    expect(ident({ name: " Red ", say: "", colour: "#c92e2e" })).toEqual({
      kind: "ident",
      details: { name: "Red", tracks: 8, colour: "#c92e2e", logoSize: "m", logoPos: "right" },
      output: evs,
    })
  })

  it("sends a clock, leaving out empty lines", () => {
    expect(clock({ seconds: "45", title: " Title ", episode: "  " })).toEqual({
      kind: "clock",
      details: { seconds: 45, bars: false, flash: true, title: "Title", logoSize: "m", logoPos: "below" },
      output: evs,
    })
  })

  it("sends a countdown for a length, without a time", () => {
    expect(countdown({ mode: "length", until: "19:30", seconds: 90 }, { ...evs, tc: "01:00:00:00" })).toEqual({
      kind: "countdown",
      details: { mode: "length", seconds: 90, look: "numbers", logoSize: "m" },
      output: { ...evs, tc: "01:00:00:00" },
    })
  })

  it("sends what the bar does only with a bar", () => {
    expect(countdown({ look: "bar", bar: "fill" }).details).toMatchObject({ look: "bar", bar: "fill" })
    expect(countdown({ look: "face", bar: "fill" }).details).not.toHaveProperty("bar")
  })

  it("sends a countdown to a time, without a timecode", () => {
    const req = countdown({ mode: "time", until: "19:30", title: "Kick-off" }, { ...evs, tc: "01:00:00:00" })
    expect(req.details).toEqual({ mode: "time", seconds: 300, until: "19:30", title: "Kick-off", look: "numbers", logoSize: "m" })
    expect(req.output).not.toHaveProperty("tc")
  })

  it("leaves out an empty timecode, and anything that isn't a setting", () => {
    expect(Object.keys(clock({}, { ...evs, tc: " " }).output).sort()).toEqual(Object.keys(evs).sort())
    const extra = { extra: 1 }
    const kinds: Kind[] = ["ident", "clock", "countdown"]
    for (const kind of kinds) {
      const req = toRequest(kind, { ...defaults(kind), ...extra }, { ...evs, ...extra })
      expect(JSON.stringify(req)).not.toContain("extra")
      expect(Object.keys(req).sort()).toEqual(["details", "kind", "output"])
    }
  })

  it("sends every file setting as text, lengths and tracks as numbers, ticks as true or false", () => {
    const requests = [
      ident(),
      clock({ seconds: "45" }, { ...evs, tc: "10:00:00:00" }),
      countdown({ seconds: "90" }),
      ...options.presets.map((p) => ident({}, p.output)),
    ]
    for (const req of requests) {
      for (const [field, value] of Object.entries(req.output)) expect(value, field).toBeTypeOf("string")
      for (const [field, value] of Object.entries(req.details)) {
        const type = ["tracks", "seconds", "barsSeconds"].includes(field) ? "number" : ["bars", "flash"].includes(field) ? "boolean" : "string"
        expect(value, field).toBeTypeOf(type)
      }
    }
  })

  it("doesn't change what was typed into something else", () => {
    expect(clock({ seconds: "3" }).details).toHaveProperty("seconds", 3)
    expect(clock({ seconds: 61 }).details).toHaveProperty("seconds", 61)
  })
})

describe("soundSpec", () => {
  const decode = (spec: string) => {
    expect(spec).toMatch(/^[A-Za-z0-9_-]+$/)
    return JSON.parse(Buffer.from(spec, "base64url").toString("utf8"))
  }

  it("holds only what changes an ident's sound", () => {
    expect(decode(soundSpec(ident({ say: "redd", colour: "#c92e2e" })))).toEqual({
      kind: "ident", name: "Red", say: "redd", tracks: 8, rate: "50i", level: "-18",
    })
  })

  it("holds only what changes a clock's sound, never its lines of text", () => {
    const text = { id: "secret", title: "secret", episode: "secret", version: "secret", part: "secret" }
    expect(decode(soundSpec(clock(text, { ...evs, tc: "10:00:00:00" })))).toEqual({
      kind: "clock", seconds: 30, bars: false, flash: true, rate: "50i", level: "-18",
    })
  })

  it("holds how long a clock's bars are, if it has any", () => {
    expect(decode(soundSpec(clock({ bars: true, barsSeconds: "45" })))).toEqual({
      kind: "clock", seconds: 30, bars: true, barsSeconds: 45, flash: true, rate: "50i", level: "-18",
    })
  })

  it("carries any letters", () => {
    expect(decode(soundSpec(ident({ name: "Rouge é 🔴" }))).name).toBe("Rouge é 🔴")
  })

  it("refuses a countdown, which is silent", () => {
    expect(() => soundSpec(countdown())).toThrow()
  })
})
