import type { NextConfig } from "next"

// Static export, served by the Go binary (embed.go). No `env` block: nothing
// secret ever reaches the client bundle.
const nextConfig: NextConfig = {
  output: "export",
  // Every address ends in a slash and is a folder with an index.html, which is
  // what the Go server looks up.
  trailingSlash: true,
  // The export has no image server; lib/images.ts makes the sizes at build.
  images: { unoptimized: true },
}

export default nextConfig
