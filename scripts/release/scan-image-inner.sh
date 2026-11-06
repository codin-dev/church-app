#!/bin/sh
# Runs INSIDE the throwaway Linux scanner container started by scan-image.sh
# (POSIX sh: the scanner image has no bash). The extraction happens here so a
# case-insensitive host filesystem cannot lose files (Foo.txt next to foo.txt).
# Mounts: /scan (these scripts, read-only), /terms.txt (read-only),
# /in (saved image and metadata, read-only). Stdin: the exported filesystem tar.
set -eu

work=/work
mkdir -p "$work/fs" "$work/layers" "$work/save" "$work/meta"
cp /in/meta/* "$work/meta/"

# A layer may hard-link to a file that lives in a lower layer; that target is
# scanned in its own layer, so only that one error is tolerated.
extract() {
  if ! err="$(tar -xf "$1" --no-same-owner -C "$2" 2>&1)"; then
    other="$(printf '%s\n' "$err" | grep -v "can't create hardlink" || true)"
    if [ -n "$other" ]; then
      echo "tar reported $(printf '%s\n' "$other" | wc -l | tr -d ' ') unexpected error line(s); paths are not shown" >&2
      exit 2
    fi
  fi
}

extract -  "$work/fs"
if [ -z "$(ls -A "$work/fs")" ]; then
  echo "Exported filesystem is empty" >&2
  exit 2
fi

extract /in/save.tar "$work/save"
find "$work/save" -type f -size +1k >"$work/layer-candidates"
n=0
while IFS= read -r f; do
  if tar -tf "$f" >/dev/null 2>&1; then
    n=$((n + 1))
    mkdir -p "$work/layers/$n"
    extract "$f" "$work/layers/$n"
    rm -f "$f"
  fi
done <"$work/layer-candidates"
rm -f "$work/layer-candidates"
if [ "$n" -eq 0 ]; then
  echo "No layers found in image" >&2
  exit 2
fi
mv "$work/save" "$work/manifests"

# Each tree is its own root, so private exceptions are written once, relative
# to the image root, and apply to the flattened filesystem and to every layer.
FORBIDDEN_TERMS_FILE=/terms.txt exec node /scan/scan-terms.mjs "$work/fs" "$work"/layers/* "$work/manifests" "$work/meta"
