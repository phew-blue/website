import type { Job } from "./types"

/** Whether nothing more will happen to it by itself. */
export const isFinished = (job: Job): boolean => job.state === "ready" || job.state === "failed"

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
