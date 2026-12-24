import { repoList } from "@/lib/repos"

export const dynamic = "force-static"

/** The repos the server's GitHub mirror may ask about: see lib/repos.ts. */
export function GET() {
  return Response.json(repoList())
}
