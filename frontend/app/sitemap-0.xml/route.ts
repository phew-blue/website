import { posts, software } from "@/lib/content"
import { SITE } from "@/lib/seo"

export const dynamic = "force-static"

/** Every page of the site. */
export function GET() {
  const paths = [
    "/",
    "/blog/",
    ...posts().map(p => `/blog/${p.id}/`),
    "/software/",
    ...software().map(e => `/software/${e.id}/`),
  ]
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      paths.map(path => `<url><loc>${SITE}${path}</loc></url>`).join("") +
      "</urlset>",
    { headers: { "Content-Type": "application/xml" } },
  )
}
