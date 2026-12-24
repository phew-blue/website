#!/usr/bin/env bash
# Vendor phew-blue/brand's bundle for the website (no branch, push or PR).
#
#   scripts/brand-sync.sh [ref] [--replace-pending]
#
# ref: a brand tag, branch or commit (default: brand's latest vX.Y.Z tag). The brand checkout is the
# sibling ../brand when present (read with git archive; its working tree is never touched; it is fetched
# only when ref is not there yet), else a shallow `gh repo clone`. For each half in
# bundles/<app>/MANIFEST.json the destination folder is deleted and the half copied in, so removed files go
# too; .brand-manifest.json is a copy of MANIFEST.json. A PENDING.md in a destination stops the sync unless
# --replace-pending. It only writes the working tree: commit on a branch and open a PR into dev
# yourself.
set -euo pipefail

ref="" replace=0
for a in "$@"; do
  case "$a" in
    --replace-pending) replace=1 ;;
    -*) echo "usage: brand-sync.sh [ref] [--replace-pending]" >&2; exit 1 ;;
    *) ref="$a" ;;
  esac
done

root="$(git rev-parse --show-toplevel)"
cd "$root"
app="$(basename "$(git remote get-url origin)" .git)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# 1. the brand repo. A worktree of this repo sits beside the main checkout, so look for brand next to both.
src=""
for cand in "$root/../brand" "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/../brand"; do
  if [ -d "$cand/.git" ] || [ -f "$cand/.git" ]; then src="$(cd "$cand" && pwd)"; break; fi
done
resolve() { git -C "$src" rev-parse --verify --quiet "$1^{commit}" >/dev/null; }
if [ -n "$src" ]; then
  if [ -z "$ref" ] || ! { resolve "origin/$ref" || resolve "$ref"; }; then git -C "$src" fetch --tags --quiet origin; fi
else
  gh repo clone phew-blue/brand "$tmp/brand" -- --quiet ${ref:+--branch "$ref"} --depth 1 >/dev/null
  src="$tmp/brand"
fi
if [ -z "$ref" ]; then
  ref="$(git -C "$src" tag --list 'v[0-9]*' --sort=-v:refname | head -n1)"
  [ -n "$ref" ] || { echo "brand-sync: brand has no vX.Y.Z tag; pass a ref" >&2; exit 1; }
fi
rev=""
for cand in "origin/$ref" "$ref" HEAD; do
  if [ "$cand" = HEAD ] && [ "$src" != "$tmp/brand" ]; then break; fi
  if resolve "$cand"; then rev="$cand"; break; fi
done
[ -n "$rev" ] || { echo "brand-sync: cannot resolve $ref in brand" >&2; exit 1; }
sha="$(git -C "$src" rev-parse --short "$rev^{commit}")"
git -C "$src" archive --format=tar "$rev" "bundles/$app" | tar -x -C "$tmp"
b="$tmp/bundles/$app"
[ -f "$b/MANIFEST.json" ] || { echo "brand-sync: brand $ref has no bundles/$app" >&2; exit 1; }

# MANIFEST.json: jq on the runners, node as the fallback
if command -v jq >/dev/null 2>&1; then
  version="$(jq -r .version "$b/MANIFEST.json")"
  halves="$(jq -r '.halves | to_entries[] | "\(.key) \(.value)"' "$b/MANIFEST.json")"
else
  version="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).version' "$b/MANIFEST.json")"
  halves="$(node -p 'Object.entries(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).halves).map(([k,v])=>k+" "+v).join("\n")' "$b/MANIFEST.json")"
fi
before="$(cat frontend/brand/VERSION 2>/dev/null | tr -d '[:space:]' || true)"; before="${before:-none}"

# 2. a PENDING.md stops the sync unless asked
pend=0
while read -r half dest; do
  if [ -f "$dest/PENDING.md" ]; then
    echo "brand-sync: $dest/PENDING.md:" >&2; cat "$dest/PENDING.md" >&2; pend=1
  fi
done <<<"$halves"
if [ $pend -eq 1 ] && [ $replace -eq 0 ]; then
  echo "brand-sync: pending edits would be replaced; re-run with --replace-pending and list them in the PR" >&2
  exit 1
fi

# 3. replace each half
while read -r half dest; do
  rm -rf "$dest"
  mkdir -p "$dest"
  cp -R "$b/$half/." "$dest/"
done <<<"$halves"
cp "$b/MANIFEST.json" .brand-manifest.json

echo "brand-sync: $app $before -> $version (brand $ref @ $sha)"
bash scripts/brand-check.sh
echo "brand-sync: now run: cd frontend && pnpm install && pnpm verify && pnpm test"
