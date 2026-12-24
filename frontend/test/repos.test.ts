import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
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

  it("lists the repo of every software file, and there is one", () => {
    const dir = join(process.cwd(), "content/software")
    const want = readdirSync(dir)
      .filter(name => name.endsWith(".md"))
      .map(name => readFileSync(join(dir, name), "utf8").match(/^repo:\s*"?([^"\n]+?)"?\s*$/m)![1])
      .sort()
    expect(want.length).toBeGreaterThan(0)
    expect(repoList()).toEqual(want)
  })

  it("fails the build for a repo outside phew-blue/", () => {
    expect(() => repoList([entry("x", "other/thing")])).toThrow(/x[^]*other\/thing[^]*phew-blue\//)
    expect(() => repoList([entry("x", "phew-blue/")])).toThrow(/phew-blue\//)
    expect(() => repoList([entry("x", "phew-blue/a/b")])).toThrow(/phew-blue\//)
    expect(() => repoList([entry("x", "Phew-Blue/a")])).toThrow(/phew-blue\//)
  })
})
