#!/usr/bin/env bash
# Drift check for the vendored phew-blue/brand bundle (frontend/brand, written by scripts/brand-sync.sh).
# For each half named in .brand-manifest.json: every file matches SHA256SUMS (an edited or missing file
# fails), no file is unlisted, and its VERSION equals the manifest's version.
# Never edit frontend/brand by hand: change brand, tag it, then `scripts/brand-sync.sh vX.Y.Z`.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
m="$root/.brand-manifest.json"
[ -f "$m" ] || { echo "brand-check: no $m (run scripts/brand-sync.sh)" >&2; exit 1; }
if command -v jq >/dev/null 2>&1; then
  dirs="$(jq -r '.halves[]' "$m")"
  want="$(jq -r .version "$m")"
else
  dirs="$(node -p 'Object.values(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).halves).join("\n")' "$m")"
  want="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).version' "$m")"
fi
[ -n "$dirs" ] || { echo "brand-check: no halves in $m" >&2; exit 1; }

fail=0
while IFS= read -r d; do
  dir="$root/$d"
  bad=0
  if [ ! -f "$dir/SHA256SUMS" ] || [ ! -f "$dir/VERSION" ]; then
    echo "brand-check: $d: VERSION or SHA256SUMS missing" >&2; fail=1; continue
  fi
  if ! (cd "$dir" && sha256sum -c --strict --quiet SHA256SUMS) >&2; then
    echo "brand-check: $d: a file differs from brand's (edited or missing; never edit it by hand)" >&2; bad=1
  fi
  listed="$(sed -E 's/^[0-9a-f]{64}  //' "$dir/SHA256SUMS" | sort)"
  present="$(cd "$dir" && find . -type f ! -name SHA256SUMS | sed 's|^\./||' | sort)"
  extra="$(comm -13 <(echo "$listed") <(echo "$present"))"
  if [ -n "$extra" ]; then
    echo "brand-check: $d: files not in SHA256SUMS:" >&2; echo "$extra" | sed 's/^/  /' >&2; bad=1
  fi
  have="$(tr -d '[:space:]' <"$dir/VERSION")"
  if [ "$have" != "$want" ]; then
    echo "brand-check: $d: VERSION is $have but .brand-manifest.json says $want" >&2; bad=1
  fi
  if [ $bad -eq 0 ]; then echo "brand-check: $d ok (brand $have)"; else fail=1; fi
done <<<"$dirs"
exit $fail
