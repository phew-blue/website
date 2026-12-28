import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"

import { personJsonLd, SITE } from "@/lib/seo"
import "./globals.css"

// Geist (the brand's type) is vendored in assets/fonts and emitted with the
// build, so first paint costs no third-party round trip and the build itself
// needs no network for fonts. Each is one variable file carrying every weight.
const geistSans = localFont({
  src: "../assets/fonts/Geist-Variable.woff2",
  weight: "100 900",
  variable: "--font-geist-sans",
  fallback: ["system-ui", "sans-serif"],
})
const geistMono = localFont({
  src: "../assets/fonts/GeistMono-Variable.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
  fallback: ["ui-monospace", "monospace"],
  // Next can only match a fallback's size to Arial or Times, neither of them monospaced.
  adjustFontFallback: false,
  preload: false,
})

// The rest is each page's own: pageMeta in lib/seo.ts.
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  icons: { icon: { url: "/favicon.svg", type: "image/svg+xml" }, apple: "/apple-touch-icon.png" },
  manifest: "/site.webmanifest",
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfcfe" },
    { media: "(prefers-color-scheme: dark)", color: "#131d2a" },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // No data-scheme: the visitor's device decides, in CSS, so no script is needed.
    <html lang="en" data-theme="phewblue" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: personJsonLd() }} />
        <a className="skip-link" href="#main-content">Skip to content</a>
        {children}
      </body>
    </html>
  )
}
