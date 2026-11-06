#!/usr/bin/env bash
# Retention for the published images, run by the Release workflow after a release:
#   scripts/release/prune-images.sh <owner> [keep]
# For church-app-backend and church-app-frontend in GHCR, keeps the newest <keep> (default 10) versions tagged
# X.Y.Z and deletes the older ones. Untagged versions are left alone: they can be the parts (platform manifests,
# attestations) of a tagged image, and deleting them would break it. Git tags and GitHub Releases are not touched;
# a deleted version can be rebuilt from its tag with release.sh.
# Needs the GitHub CLI (gh) with a token that may delete package versions (in Actions: the repository needs the
# Admin role in the package's Manage Actions access).
set -euo pipefail

die() { echo "Eroare: $*" >&2; exit 1; }
say() { echo "==> $*"; }

[ "$#" -ge 1 ] && [ "$#" -le 2 ] || { echo "Folosire: $0 <owner> [câte-versiuni-păstrez]" >&2; exit 2; }
owner="$1"
keep="${2:-10}"
[[ "$owner" =~ ^[A-Za-z0-9-]+$ ]] || die "Numele \"$owner\" nu e un cont GitHub valid."
# at least one, so the version just published is never deleted
[[ "$keep" =~ ^[1-9][0-9]*$ ]] || die "Numărul de versiuni păstrate trebuie să fie cel puțin 1 (am primit \"$keep\")."

command -v gh >/dev/null 2>&1 || die "Lipsește GitHub CLI (gh)."
type="$(gh api "users/$owner" -q .type)" || die "Nu pot citi contul $owner din GitHub."
if [ "$type" = "Organization" ]; then base="orgs/$owner"; else base="users/$owner"; fi

failed=0
for package in church-app-backend church-app-frontend; do
  # one line per version tagged X.Y.Z: "<created_at> <id> <tags>", newest first
  list="$(gh api --paginate "$base/packages/container/$package/versions" \
    -q '.[] | select(any(.metadata.container.tags[]; test("^[0-9]+\\.[0-9]+\\.[0-9]+$"))) | "\(.created_at) \(.id) \(.metadata.container.tags | join(","))"')" ||
    die "Nu pot citi versiunile pachetului $package."
  old="$(printf '%s\n' "$list" | sed '/^$/d' | sort -r | tail -n +"$((keep + 1))")"
  if [ -z "$old" ]; then
    say "$package: nimic de șters (păstrez ultimele $keep versiuni)."
    continue
  fi
  while read -r _ id tags; do
    if gh api -X DELETE "$base/packages/container/$package/versions/$id" >/dev/null; then
      say "$package: am șters versiunea $tags."
    else
      echo "Atenție: nu am putut șterge $package $tags." >&2
      failed=1
    fi
  done <<<"$old"
done
exit "$failed"
