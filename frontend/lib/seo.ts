import type { Metadata } from "next"

import type { Post } from "./content"
import { personalInfo } from "./personal"

export const SITE = "https://phew.blue"

interface PageMeta {
  title?: string
  description?: string
  /** The page's address, with its last slash. */
  path: string
  /** Open Graph type: "article" for blog posts. */
  type?: "website" | "article"
  /** For search engines, if not the usual. */
  robots?: Metadata["robots"]
}

/** The title, description, canonical address and social tags of a page. */
export function pageMeta({
  title = `phew.blue — ${personalInfo.name} · Broadcast Technology & Software`,
  description = personalInfo.professionalDescription,
  path,
  type = "website",
  robots,
}: PageMeta): Metadata {
  const url = SITE + path
  // Social platforms need an absolute URL and won't accept the brand SVG, so
  // this is a pre-rendered raster, made again after brand changes.
  const image = `${SITE}/og-image.png`
  return {
    title,
    description,
    alternates: { canonical: url },
    robots,
    openGraph: {
      siteName: "phew.blue",
      title,
      description,
      type,
      url,
      images: { url: image, width: 1200, height: 630, alt: `${personalInfo.name} — ${personalInfo.title}` },
    },
    twitter: { card: "summary_large_image", images: image },
  }
}

/** Ready for a script element: an escaped `<` can't end it, whatever a title says. */
const jsonLd = (data: Record<string, unknown>) =>
  JSON.stringify({ "@context": "https://schema.org", ...data }).replaceAll("<", "\\u003c")

/**
 * schema.org Person, from the same details as the rest of the site so the
 * structured data can't drift from what's shown.
 */
export const personJsonLd = () => jsonLd({
  "@type": "Person",
  name: personalInfo.name,
  url: `${SITE}/`,
  jobTitle: personalInfo.title,
  email: `mailto:${personalInfo.email}`,
  description: personalInfo.professionalDescription,
  sameAs: [personalInfo.linkedin, personalInfo.github],
  address: {
    "@type": "PostalAddress",
    addressCountry: personalInfo.location,
  },
  areaServed: personalInfo.areasServed,
  knowsAbout: [...new Set([...personalInfo.technicalSkills, ...personalInfo.occupationSkills])],
})

export function postJsonLd({ id, data }: Pick<Post, "id" | "data">) {
  const url = `${SITE}/blog/${id}/`
  return jsonLd({
    "@type": "BlogPosting",
    headline: data.title,
    description: data.description,
    datePublished: data.date,
    keywords: data.tags,
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    author: { "@type": "Person", name: personalInfo.name, url: `${SITE}/` },
  })
}
