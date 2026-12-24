# phew.blue

The [phew.blue](https://phew.blue) website: a Next.js static export served by a small Go binary, deployed to Kubernetes via Flux GitOps.

## Stack

- **Pages:** Next.js 16 static export, React 19, Tailwind CSS v4 and the vendored Phew Blue brand kit (light and dark), in `frontend/`
- **Server:** Go, standard library only, with the pages embedded
- **Container:** distroless, non-root, port 8080
- **Registry:** `ghcr.io/phew-blue/website`

## Development

Needs Node 24, pnpm and Go 1.26 (`mise install` gets all three).

```bash
cd frontend
pnpm install
pnpm dev             # dev server at http://localhost:3000
pnpm run verify      # types, brand kit check, page build
pnpm test            # compares the build with what the site should say

cd ..
go test ./...
go run .             # the built site at http://localhost:8080
```

See [CLAUDE.md](CLAUDE.md) for the layout, the content rules and how to update the brand kit.

## Deployment

Images are built and pushed automatically:

- **`dev` branch** → `:dev` tag → deployed to `website.dev.phew.blue`
- **`v*` tags** → versioned tags + `latest` → deployed to `phew.blue`

Releases are created via the **Prepare Release** workflow dispatch.

## Licence

All rights reserved; the repository is public to be read, not reused. See [LICENSE](LICENSE).
