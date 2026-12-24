/*
 * Dates as the site writes them. Always in UTC: the page is made once, at
 * build time, and must say the same in the visitor's browser wherever that is.
 */

/** Jun 2026 */
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })

/** 24 June 2026 */
export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
