import { describe, expect, it } from "vitest"

import { repoList, type RepoEntry } from "@/lib/repos"

const entry = (id: string, repo: string): RepoEntry => ({ id, data: { repo } })

describe("repoList", () => {
  it("is every software entry's repo, sorted", () => {
    expect(repoList([entry("b", "phew-blue/zeta"), entry("a", "phew-blue/alpha")])).toEqual([
      "phew-blue/alpha",
      "phew-blue/zeta",
    ])
  })

  it("lists the repos of the real content", () => {
    expect(repoList()).toEqual(["phew-blue/scan", "phew-blue/wallpaper-info", "phew-blue/xeebra-ctrl"])
  })

  it("fails the build for a repo outside phew-blue/", () => {
    expect(() => repoList([entry("x", "other/thing")])).toThrow(/x[^]*other\/thing[^]*phew-blue\//)
    expect(() => repoList([entry("x", "phew-blue/")])).toThrow(/phew-blue\//)
    expect(() => repoList([entry("x", "phew-blue/a/b")])).toThrow(/phew-blue\//)
    expect(() => repoList([entry("x", "Phew-Blue/a")])).toThrow(/phew-blue\//)
  })
})
