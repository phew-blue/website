# CLAUDE.md

**This repo is public.** Nothing private goes into code, comments, docs, commit messages or pull requests: no secrets, no internal addresses or cluster details, no names of private apps, no notes about who decided what. See `LICENSE`: it can be read, not reused.

## Overview

The [phew.blue](https://phew.blue) website: a static personal/portfolio site for Robert Sumner (broadcast technology specialist). A Next.js static export embedded in one Go binary, deployed to Kubernetes via Flux GitOps from the home-ops repo.

**Tech Stack:**
- Pages: Next.js 16 and React 19 in `frontend/`, `output: "export"` (rendered at build time, no server rendering), TypeScript
- Styling: Tailwind CSS v4 and the Phew Blue brand kit vendored in `frontend/brand`, light and dark by the visitor's device
- Server: Go, standard library only, at the repo root. Embeds `frontend/out`
- Container: distroless static on port 8080 (`Dockerfile`). Runs as any non-root user on a read-only disk; needs no writable folder
- Registry: `ghcr.io/phew-blue/website`
- Tools: Node 24, Go 1.26, pnpm (exact version in `frontend/package.json`, `packageManager`)

## Commands

In `frontend/`:

```bash
pnpm install
pnpm dev               # dev server at http://localhost:3000
pnpm build             # the pages, into frontend/out
pnpm run verify        # types, brand kit check, page build
pnpm test              # after a build: it compares the build with test/baseline.json
pnpm run og            # make public/og-image.png again (needs a build and Chrome)
pnpm run icons         # make the tab, home screen and manifest icons again
pnpm run media         # after a build: the media pages with a stand-in service (see Media)
```

At the root:

```bash
go vet ./... && go test ./...
go run .               # serve frontend/out on http://localhost:8080 (PORT changes it); build the pages first
scripts/brand-sync.sh v1.28.0   # vendor that version of the brand kit
```

CI (`ci.yml` on pull requests and tags, `dev.yml` on `dev`) runs `go vet`, `pnpm run verify` (the page build), `go test -race` (after the build, because a test checks the built `repos.json`), and `pnpm test`, then builds the image.

## Key Directories

- `main.go`, `static.go`, `ghmirror.go`, `webfinger.go`: the server, its static files, the GitHub mirror, WebFinger. `frontend/embed.go` embeds the pages
- `frontend/app/`: routes, `layout.tsx`, `globals.css`, the sitemaps
- `frontend/components/`: `Navigation`, `Logo`, `SoftwareSection`, `RepoLive`, `BlogSection`, `ContactSection`, `EntryCard`, `PageHeader`, `BootSequence` (switched off)
- `frontend/content/`: `software/` (Markdown entries pointing at GitHub repos), `blog/`, `portfolio/` (projects and experience), `bootSequences/` (YAML)
- `frontend/lib/`: `content.ts` (loads content, holds the schemas), `markdown.ts`, `images.ts`, `personal.ts`, `seo.ts`, `github.ts` (shared by the build and the browser), `github-build.ts` (build only: reads `GITHUB_TOKEN`)
- `frontend/assets/`: fonts, photos, and each app's icon and screenshots in `software/`; content files reach them by relative path or `@assets/...`
- `frontend/public/`: files served as they are, by a fixed address
- `frontend/scripts/`: `site-snapshot.mjs`, and `og/` for the social card
- `frontend/brand/`: the vendored brand kit. `scripts/brand-sync.sh` writes it, `scripts/brand-check.sh` guards it
- `docs/superpowers/specs/`: old design specs, kept as history

## Content

- A new software entry is a Markdown file in `frontend/content/software/` with its `repo` (`phew-blue/<name>`), plus an icon under `frontend/assets/`. It adds its page, lets its repo through the GitHub mirror, and needs the snapshot baseline refreshed (see The snapshot): the new page is in the build but not in `test/baseline.json`.
- New software, posts and portfolio entries go in `frontend/content/` and must match the schemas in `lib/content.ts`. A mistake fails the build and names the file and field: an unknown field, a missing image, a file in a subfolder.
- Images in content must be in `frontend/assets/` or `frontend/content/`; the build makes the sizes. In Markdown use `![alt](path)`: `<img>` written as HTML fails the build. GIF isn't supported.
- `draft: true` on a post shows it in `pnpm dev` only.
- Update personal and contact details only in `frontend/lib/personal.ts`, never inline in components. It also feeds the schema.org `Person` in `lib/seo.ts`, so adding a field there is how it reaches structured data.
- The software pages render changelog entries parsed from the *listed repos'* GitHub release notes (`lib/github.ts` matches `- feat(...)/fix(...)/chore(...)` lines, or bullets under `Features`/`Fixes` headings), so repos featured here should keep release notes in that format.

**The snapshot.** `frontend/test/baseline.json` records what every page says: titles, social and robots tags, structured data, text, links and image descriptions. `pnpm test` fails when the build in `frontend/out` says something else, or an image is missing. After changing content on purpose, build, look at the pages, then refresh it from that build: `go run .` at the root, and in `frontend/` `node scripts/site-snapshot.mjs http://localhost:8080 --out test/baseline.json`. Read the diff before committing it.

## Brand kit

- Never edit `frontend/brand/` by hand: `brand-check.sh` fails on it. Change the brand repo, release it, then run `scripts/brand-sync.sh vX.Y.Z`.
- The kit pins `next`, `react` and `react-dom` (`frontend/brand/DEPS.json`). Bump them with a kit sync; Renovate leaves them alone.
- Colours come only from the kit's variables (`--bg`, `--surface`, `--surface-raised`, `--text`, `--text-muted`, `--border`, `--accent`, `--accent-text`, `--ok`, `--warn`; `frontend/brand/tokens.css`). Never hardcode one: it would be wrong in the other scheme. Text is 16 px, secondary text 14 px, nothing under 12 px.
- Pieces more than one page uses (`.page`, `.panel`, `.row`, `.pill`, `.tag`, `.btn`, `.prose`) are in `app/globals.css`; the rest are CSS modules beside their component. Don't name a global class after a Tailwind utility (`container`, `block`): the utility wins.

## Media

`/media` is a private section: pages that make broadcast test videos with a separate service at `/media/api/v1` on the same origin. The service isn't in this repo. **Nothing about it or its login belongs here**: no addresses, no user names, no rules about who may see it. `lib/media/types.ts` has what the pages need to know of its API.

- The section is off, and every address in it an ordinary 404, unless the server is started with `WEBSITE_MEDIA=on`. Without a service, `/media/api` then answers 503 and the pages say so.
- `pnpm run media [--port 7781] [--host 0.0.0.0] [--origin https://...]` serves the built pages with a stand-in for the service (`scripts/media-stand-in.mjs`): made-up videos, sounds and drawings, kept in memory. Add `?standin=signed-out`, `down`, `slow` or `nospace` to any address to see that state, `?standin=off` to end it, and `?standin=restart` to make unfinished videos fail. None of it is in the build.
- Pages go inside `components/media/MediaShell.tsx`, which has the heading, the tabs and the connection to the service. It keeps its contents mounted when the login runs out or the service stops, so that nothing typed is lost.
- A form page is built from `Preview`, `Field` around each control, `OutputSettings` and `MakeVideo`, as in `IdentForm.tsx`. `useForm` holds what the form says and remembers it on the device, except the fields it is told to forget: titles are never kept. `useRequest` holds the request and its one problem; `focusField` finds a field by its `data-field`, the name the service uses for it.
- `JobList` goes below every form and takes no props: it shows the videos of every kind. The parts of a programme that were made together (a set) are one group in it, with one download for all of them. `MediaShell` holds the list and asks for it: every second while a video is being made, on the pages that show the list; every five seconds on any page while the service doesn't answer; otherwise only when the page is opened or comes back. Run whatever changes something through `useOnce`, or a double tap does it twice.
- `/media/countdown/live/` is outside the shell and stands alone: it reads what "Show it live" stored (`lib/media/live.ts`) and may run for hours on a screen with nobody near. Once the drawing page has loaded it needs no network, and its number is always worked out from the clock, never counted. Nothing may come over the picture unasked, but for one line at the start if the browser wants a tap before it keeps the screen on. "Show it live" gets there through Next's router, because that tap counts only within the same document; so whatever the live page starts, it has to undo when it is left. An iPhone sends a click only to what listens for it below `<body>`, so not to `window`.
- The public pages know nothing of it but `components/MediaLink.tsx`, the menu item. It makes a request only on a device that has used the section. The pages are `noindex` and not in the sitemap.
- What is typed as a title never goes into an address or a log. Downloads are plain links.

## Deployment Model

Dev and prod run simultaneously in the home-ops cluster (phew-blue/home-ops):

- **dev**: push to the `dev` branch → `.github/workflows/dev.yml` builds and pushes the `:dev` image → auto-deployed to the `dev` namespace → https://website.dev.phew.blue
- **prod**: `v*` tag → `.github/workflows/ci.yml` builds versioned + `latest` images → deployed to the `default` namespace from `main` → https://phew.blue

Releases are cut via the **Prepare Release** workflow dispatch (`prepare-release.yml`): it bumps `VERSION` and `frontend/package.json` from the `dev` branch and opens a release PR into `main`. Merge that with a merge commit, not squash. `auto-tag.yml` then tags it and merges `main` back into `dev`, and `create-release.yml` publishes the release. Day-to-day work targets `dev`; `main` is updated through release PRs.

Kubernetes manifests live in home-ops at `kubernetes/apps/default/website/` (prod) and `kubernetes/apps/dev/website/` (dev) — image bumps and HTTPRoute changes happen there, not in this repo.

## Release data

- It is rendered **twice**: at build time, then refreshed in the browser on load (`components/RepoLive.tsx`), so a release published since the last deploy appears without a rebuild. The build's version is the fallback and must stay correct on its own: with JS off, or GitHub unreachable, the page shows what the build saw.
- The browser asks the site's own mirror, `/api/gh/<owner>/<repo>[/releases]` (`ghmirror.go`), which answers only for the repos the site lists and caches in memory for 10 minutes, shared by all visitors. Visitors never contact GitHub. The list is `repos.json`, exported by the pages build (`frontend/app/repos.json/route.ts`) from the `repo` of each `frontend/content/software` entry, which must be `phew-blue/<name>`; the server reads it from the embedded files at start. Adding a software entry is what lets its repo through; any other name gets a JSON 404 without a GitHub call. A bare `.keep` build has no list, so the mirror answers 404 for everything.
- The server reads an optional scopeless, read-only token from `WEBSITE_GITHUB_TOKEN`: 5000 requests an hour instead of 60. It is the 1Password item `website-github`, field `WEBSITE_GITHUB_TOKEN`, supplied by the ExternalSecret in home-ops at `kubernetes/apps/default/website/app/externalsecret.yaml`. Without it the mirror still works anonymously, but `mirrorTTL` should go up to 30 minutes: three repos with two endpoints each cost 36 requests an hour at ten.
- The page build reads `GITHUB_TOKEN`. Without it a build can hit the anonymous limit and bake in no release data; the refresh covers that. It must never reach the browser: only `lib/github-build.ts` reads it, and that module can't be imported by client code. The Docker build gets it as a BuildKit secret, never a build argument.

## Conventions

- Conventional Commits: `type(scope): description` (e.g. `feat(software): ...`, `fix(server): ...`). No `Co-Authored-By` trailers.

## Gotchas

- `frontend/out/.keep` is committed so that Go builds before the pages have been built. Such a binary has no pages to serve.
- The first-visit start-up check is switched off: to switch it on, add `import { BootSequence } from "@/components/BootSequence"` and put `<BootSequence />` before `<Navigation />` in `frontend/app/page.tsx`. It plays on the first visit only, gated by the `phew-blue-boot-seen` localStorage key; clear that to see it again.
- `pnpm dev` has no `/api/gh`, so the refresh gets a 404 there and the pages keep their built-in data. Use the Go server to see it work.
- `[hidden] { display: none !important }` in `globals.css` is load-bearing: `.pill` and `.btn` set `display`, which outranks the browser's own rule for `[hidden]` and would show empty ones.
- `data-gh` attributes mark what comes from GitHub. The snapshot leaves those elements out, because they change without a deploy.
- Geist is vendored in `frontend/assets/fonts`, so builds need no network for fonts.
- The icons in `public/` (`favicon.*`, `apple-touch-icon.png`, `icons/`) are generated artefacts, committed: change `scripts/icons.mjs` and run `pnpm run icons`, then put the new SHA-256 of `favicon.svg` in `test/baseline.json`.
- `public/og-image.png` is a generated artefact, committed. After brand or title changes run `pnpm build && pnpm run og` (`CHROME_BIN` names the browser), then refresh the baseline, which records its hash.
