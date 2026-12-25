import type { Job } from "./types"

/** Whether nothing more will happen to it by itself. */
export const isFinished = (job: Job): boolean => job.state === "ready" || job.state === "failed"

/** What there is on the list of a set: its jobs, part 1 first. */
export interface JobSet {
  id: string
  title: string
  /** How many parts it was made with. */
  count: number
  jobs: Job[]
}

/** What has one place on the list: a job, or a set. */
export type Entry = Job | JobSet
export const isSet = (entry: Entry): entry is JobSet => "jobs" in entry
const jobsOf = (entry: Entry): Job[] => (isSet(entry) ? entry.jobs : [entry])

/** Whether nothing more will happen to any of it by itself. */
export const isDone = (entry: Entry): boolean => jobsOf(entry).every(isFinished)
/** Whether there is a file for all of it. */
export const isReady = (entry: Entry): boolean => jobsOf(entry).every((job) => job.state === "ready")

/** Which part of a set a job is: "1 of 3". */
export const partOf = (job: Job): string | undefined =>
  job.set && job.request.kind === "clock" ? job.request.details.part : undefined

/** What to call a job where nothing around it says which set it is in. */
export const nameOf = (job: Job): string => (partOf(job) ? `${job.title}, part ${partOf(job)}` : job.title)

/** The list with the jobs of each set together, at the place of the first of them. */
export function entries(list: Job[]): Entry[] {
  const sets = new Map<string, JobSet>()
  const all: Entry[] = []
  for (const job of list) {
    if (!job.set) {
      all.push(job)
      continue
    }
    const { id, count } = job.set
    const set = sets.get(id)
    if (set) set.jobs.push(job)
    else all.push(sets.set(id, { id, count, title: job.title, jobs: [job] }).get(id)!)
  }
  const number = (job: Job) => parseInt(partOf(job) ?? "")
  for (const { jobs } of sets.values()) jobs.sort((a, b) => number(a) - number(b))
  return all
}

/** The new list, but with no job further back within its state than it was. */
export const steady = (before: Job[], now: Job[]): Job[] =>
  now.map((job) => {
    const was = before.find((b) => b.id === job.id && b.state === job.state)?.progress
    return job.progress !== null && was != null && was > job.progress ? { ...job, progress: was } : job
  })

/** How far an unfinished job is, in a few words. */
export function stage({ state, position }: Job): string {
  switch (state) {
    // The one that is being made counts as one ahead.
    case "waiting": return position > 1 ? `Waiting, ${position} ahead` : "Next up"
    case "sound": return "Making the sound"
    case "drawing": return "Drawing"
    case "writing": return "Writing the file"
    case "preview": return "Making the preview"
    default: return ""
  }
}
