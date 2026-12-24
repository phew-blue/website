import { software } from "./content"

/**
 * The repos the site lists, sorted, each "phew-blue/<name>". The server's
 * GitHub mirror answers for these and nothing else, so a software entry is
 * what lets its repo through. An entry outside phew-blue/ fails the build.
 */
export type RepoEntry = { id: string; data: { repo: string } }

export function repoList(entries: RepoEntry[] = software()): string[] {
  const repos = entries.map(({ id, data }) => {
    if (!/^phew-blue\/[A-Za-z0-9._-]{1,64}$/.test(data.repo) || /\/\.\.?$/.test(data.repo)) {
      throw new Error(`content/software/${id}.md: repo "${data.repo}" must be phew-blue/<name>`)
    }
    return data.repo
  })
  return [...new Set(repos)].sort()
}
