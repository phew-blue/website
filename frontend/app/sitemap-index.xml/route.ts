import { SITE } from "@/lib/seo"

// robots.txt names this address, and search engines know it. It lists the one sitemap.
export const dynamic = "force-static"

export function GET() {
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>' +
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      `<sitemap><loc>${SITE}/sitemap-0.xml</loc></sitemap></sitemapindex>`,
    { headers: { "Content-Type": "application/xml" } },
  )
}
