import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      "@": path("."),
      // The real module throws outside a server build; this is the package's own empty one.
      "server-only": path("node_modules/server-only/empty.js"),
    },
  },
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    environment: "node",
  },
})
