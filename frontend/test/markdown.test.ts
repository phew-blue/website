import { describe, expect, it } from "vitest"

import { posts, software } from "@/lib/content"
import { renderMarkdown } from "@/lib/markdown"

const headings = (html: string) => [...html.matchAll(/<h[1-6] id="([^"]*)">(.*?)<\/h[1-6]>/g)].map(m => [m[1], m[2]])

// Expected ids and text are what phew.blue served before the move from Astro.
describe("the live pages", () => {
  it("gives the blog post its headings, ids and curly quotes", async () => {
    const html = await renderMarkdown(posts()[0].body, posts()[0].file)
    expect(headings(html)).toEqual([
      ["tldr", "TL;DR"],
      ["1-sql-server-2005-wont-install", "1. SQL Server 2005 won’t install"],
      [
        "not-enough-free-disk-space-in-sql-servers-data-folder",
        "“Not enough free disk space in SQL Server’s Data folder”",
      ],
      ["2-net-framework-20-not-found", "2. .NET Framework 2.0 not found"],
      ["3-snmp-setup-fails", "3. SNMP setup fails"],
    ])
    expect(html).toContain("which won’t install on Windows 11")
    // Code keeps its straight quotes.
    expect(html).toContain("# 1. SQL Server 2005 won't install")
  })

  it("gives the xeebra-ctrl page its headings", async () => {
    const app = software().find(s => s.id === "xeebra-ctrl")!
    const html = await renderMarkdown(app.body, app.file)
    expect(headings(html)).toEqual([
      ["what-it-does", "What it does"],
      ["running-it", "Running it"],
    ])
  })
})

describe("renderMarkdown", () => {
  it("colours code for both schemes, and leaves the choice to the CSS", async () => {
    const html = await renderMarkdown('```powershell\nInvoke-WebRequest "x"\n```', "test.md")
    expect(html).toContain('<span style="--shiki-light:#005CC5;--shiki-dark:#79B8FF">Invoke-WebRequest</span>')
    expect(html).not.toMatch(/style="(color|background)/)
  })

  it.each(["```", "```no-such-language"])("treats a block opened with %s as plain text", async fence => {
    const html = await renderMarkdown(`${fence}\nplain text\n\`\`\``, "test.md")
    expect(html).toContain("--shiki-light:#24292e;--shiki-dark:#e1e4e8")
    expect(html).toContain('<span class="line"><span>plain text</span></span></code></pre>')
  })

  it("renders tables and nested lists", async () => {
    const html = (await renderMarkdown("| a | b |\n| - | - |\n| 1 | 2 |\n\n- one\n  - two\n", "test.md")).replace(/\n/g, "")
    expect(html).toContain(
      "<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>",
    )
    expect(html).toContain("<ul><li>one<ul><li>two</li></ul></li></ul>")
  })
})
