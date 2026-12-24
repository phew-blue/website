import "server-only"

import { fetchRepoData, type RepoData } from "./github"

/**
 * The index page and every detail page ask for the same repos during one
 * build. Unauthenticated GitHub allows 60 requests/hour per IP, so keep one
 * answer per repo rather than paying two calls per page.
 */
const cache = new Map<string, Promise<RepoData>>()

/**
 * Release data at build time, straight from GitHub. The token is read only
 * here, in a module that cannot be imported by browser code, so it can never
 * reach a client bundle.
 */
export function buildRepoData(slug: string): Promise<RepoData> {
  let hit = cache.get(slug)
  if (!hit) {
    const token = process.env.GITHUB_TOKEN
    hit = fetchRepoData("https://api.github.com/repos", slug, token ? { Authorization: `Bearer ${token}` } : {})
    cache.set(slug, hit)
  }
  return hit
}
