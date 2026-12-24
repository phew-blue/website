# syntax=docker/dockerfile:1

# The pages: a Next.js static export, in frontend/out. The brand kit is
# vendored in frontend/brand, so nothing but npm packages and release data
# comes from the network.
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
# The pnpm version is pinned once, in package.json.
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
# The build calls the GitHub API for repo and release data. Unauthenticated
# that is 60 requests/hour per IP, shared across every runner on that address,
# and exceeding it yields a site with no versions rather than a failure.
#
# Mounted as a BuildKit secret rather than passed as a build-arg: build-args
# are recorded in image history and would ship the token in the published
# image. The mount exists only for this RUN.
RUN --mount=type=secret,id=github_token \
    GITHUB_TOKEN="$(cat /run/secrets/github_token 2>/dev/null || true)" \
    pnpm build

# The server, with the pages inside it. It uses only the standard library, so
# there is no go.sum and nothing to download.
FROM golang:1.26-alpine@sha256:4d2cf55d41880773be5cf6ad35fbdd53d3555d44e476a7892594482eac973bbe AS build
WORKDIR /src
COPY go.mod *.go ./
COPY frontend/embed.go ./frontend/
COPY --from=frontend /src/frontend/out ./frontend/out
RUN CGO_ENABLED=0 go build -ldflags="-s -w" -o /website .

# One static binary that reads and writes no files, so it runs as any user and
# on a read-only disk.
FROM gcr.io/distroless/static:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=build /website /website
EXPOSE 8080
ENTRYPOINT ["/website"]
