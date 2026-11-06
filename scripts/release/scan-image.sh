#!/usr/bin/env bash
# Scans a Docker image for forbidden terms: every layer's files (so deleted
# files are seen too), the flattened filesystem (including .next and dist),
# the image metadata (labels, environment, history) and the saved manifests.
# Extraction and scanning run in a throwaway Linux container (case-sensitive
# filesystem), with the scripts and the term list mounted read-only.
# Usage: scripts/release/scan-image.sh <image>
# Env: FORBIDDEN_TERMS_FILE (default ~/.config/chapp/forbidden-terms.txt),
#      SCAN_RUNNER_IMAGE (default node:24-alpine, must be available locally or pullable).
# Exit codes: 0 clean, 1 matches, 2 usage or setup error (including a missing image).
set -euo pipefail

if [ "$#" -ne 1 ] || [ -z "$1" ]; then
  echo "Usage: $0 <image>" >&2
  exit 2
fi
image="$1"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
terms="${FORBIDDEN_TERMS_FILE:-$HOME/.config/chapp/forbidden-terms.txt}"
runner="${SCAN_RUNNER_IMAGE:-node:24-alpine}"

if [ ! -s "$terms" ]; then
  echo "Term list missing or empty: $terms" >&2
  exit 2
fi
if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "Image not found: $image" >&2
  exit 2
fi

work="$(mktemp -d "${TMPDIR:-/tmp}/scan-image.XXXXXX")"
container="scan-image-$$-$(date +%s)"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

mkdir -p "$work/in/meta"
docker image inspect "$image" >"$work/in/meta/inspect.json"
docker history --no-trunc --format '{{.CreatedBy}} {{.Comment}}' "$image" >"$work/in/meta/history.txt"
docker save "$image" -o "$work/in/save.tar"
docker create --name "$container" "$image" >/dev/null

docker export "$container" | docker run --rm -i --network none \
  -v "$here":/scan:ro -v "$terms":/terms.txt:ro -v "$work/in":/in:ro -v /work \
  "$runner" sh /scan/scan-image-inner.sh
