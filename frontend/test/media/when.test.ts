import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { bytes, clock, nextTime, remaining, roughly } from "@/lib/media/when"

// nextTime reads the device's clock, so each test says which zone the device
// is in, and the answers are compared as moments. The zone the tests happen to
// be run in then makes no difference.
const zone = process.env.TZ
const deviceIn = (tz: string) => { process.env.TZ = tz }
afterEach(() => {
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
})

const next = (hhmm: string, now: string) => nextTime(hhmm, new Date(now)).toISOString()

describe("nextTime in London", () => {
  beforeEach(() => deviceIn("Europe/London"))

  it.each([
    ["later today", "19:30", "2027-01-10T18:00:00Z", "2027-01-10T19:30:00.000Z"],
    ["later today, in summer", "19:30", "2027-07-10T18:00:00Z", "2027-07-10T18:30:00.000Z"],
    ["earlier today", "17:59", "2027-01-10T18:00:00Z", "2027-01-11T17:59:00.000Z"],
    ["the last instant before", "18:00", "2027-01-10T17:59:59.999Z", "2027-01-10T18:00:00.000Z"],
    ["this very minute", "18:00", "2027-01-10T18:00:00Z", "2027-01-11T18:00:00.000Z"],
    ["later in this minute", "18:00", "2027-01-10T18:00:30Z", "2027-01-11T18:00:00.000Z"],
    ["midnight", "00:00", "2027-01-10T18:00:00Z", "2027-01-11T00:00:00.000Z"],
    ["midnight at the end of a year", "00:00", "2027-12-31T23:59:00Z", "2028-01-01T00:00:00.000Z"],
    ["a time the clocks skip", "01:30", "2027-03-28T00:10:00Z", "2027-03-28T01:30:00.000Z"], // 02:30 BST
    ["a time that comes twice", "01:30", "2027-10-30T23:10:00Z", "2027-10-31T00:30:00.000Z"], // 01:30 BST
    ["tomorrow, over a clock change", "12:00", "2027-03-27T13:00:00Z", "2027-03-28T11:00:00.000Z"],
  ])("%s", (_, hhmm, now, expected) => {
    expect(next(hhmm, now)).toBe(expected)
  })
})

it.each([[0, "0:00"], [5, "0:05"], [750, "12:30"], [3599, "59:59"], [3600, "1:00:00"], [86_399, "23:59:59"]])(
  "%d seconds are %s on a clock", (seconds, text) => expect(clock(seconds)).toBe(text))

it("nextTime follows the device's clock wherever it is", () => {
  deviceIn("America/New_York")
  expect(next("19:30", "2027-01-10T18:00:00Z")).toBe("2027-01-11T00:30:00.000Z")
  deviceIn("UTC")
  expect(next("19:30", "2027-07-10T18:00:00Z")).toBe("2027-07-10T19:30:00.000Z")
})

it.each([
  [10_000, 0, 10],
  [10_000, 1, 10],
  [10_000, 1000, 9],
  [10_000, 9999, 1],
  [10_000, 10_000, 0],
  [10_000, 99_999, 0],
])("remaining(%d, %d) is %d", (target, now, seconds) => {
  expect(remaining(target, now)).toBe(seconds)
})

it.each([
  [135_000_000, "135 MB"],
  [26_640_000_000, "26.6 GB"],
  [483_852_845, "484 MB"],
  [50_000_000_000, "50 GB"],
  [999_600_000, "1 GB"],
  [400_000, "0.4 MB"],
])("bytes(%d) is %s", (n, text) => {
  expect(bytes(n)).toBe(text)
})

it.each([
  [5, "about 1 minute"],
  [60, "about 1 minute"],
  [840, "about 14 minutes"],
  [5400, "about 90 minutes"],
  [7199, "about 2 hours"],
  [7200, "about 2 hours"],
  [12_000, "about 3 hours"],
])("roughly(%d) is %s", (seconds, text) => {
  expect(roughly(seconds)).toBe(text)
})
