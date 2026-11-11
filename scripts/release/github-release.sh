#!/usr/bin/env bash
# Second step of a release, after release.sh published the images and the tag vX.Y.Z was pushed:
#   scripts/release/github-release.sh <X.Y.Z>
# Creates the GitHub Release for the tag, with the CHANGELOG section as notes and one asset,
# church-app-deploy-X.Y.Z.tar.gz: the deploy/ folder of the tagged commit (release.env holds the real
# REGISTRY and APP_VERSION). A client installs from that archive alone: no git, no clone.
# Order: checks (version, tag local and on origin, release.env in the tag, CHANGELOG section, no release yet)
# -> build the archive -> scan it -> create the release -> print the download command for clients.
# Needs the GitHub CLI (gh), logged in with access to the repository.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
cd "$root"

die() { echo "Eroare: $*" >&2; exit 1; }
say() { echo "==> $*"; }

[ "$#" -eq 1 ] || { echo "Folosire: $0 <X.Y.Z>" >&2; exit 2; }
version="$1"
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] ||
  die "Versiunea \"$version\" nu este semver (X.Y.Z, de exemplu 1.2.3)."
tag="v$version"
asset="church-app-deploy-$version.tar.gz"

command -v gh >/dev/null 2>&1 || die "Lipsește GitHub CLI (gh). Instalați-l și autentificați-vă (gh auth login)."
repo="$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null)" ||
  die "Nu pot afla depozitul GitHub (gh repo view). Verificați gh auth status și remote-ul origin."

terms="${FORBIDDEN_TERMS_FILE:-$HOME/.config/chapp/forbidden-terms.txt}"
export FORBIDDEN_TERMS_FILE="$terms"
[ -s "$terms" ] || die "Lista privată de termeni lipsește sau e goală ($terms). Nu public nimic."

work="$(mktemp -d "${TMPDIR:-/tmp}/github-release.XXXXXX")"
trap 'rm -rf "$work"' EXIT

say "Verific tag-ul $tag"
git rev-parse -q --verify "refs/tags/$tag" >/dev/null ||
  die "Tag-ul $tag nu există local. Publicați întâi versiunea cu scripts/release/release.sh $version."
local_commit="$(git rev-parse "$tag^{commit}")"
remote_commit="$(git ls-remote origin "refs/tags/$tag^{}" | cut -f1)"
[ -n "$remote_commit" ] || die "Tag-ul $tag nu este pe GitHub. Publicați-l: git push origin $tag"
[ "$remote_commit" = "$local_commit" ] || die "Tag-ul $tag de pe GitHub arată spre alt commit decât cel local. Nu public nimic."

release_env="$(git show "$tag:deploy/release.env" 2>/dev/null)" || die "Tag-ul $tag nu conține deploy/release.env."
grep -qx "APP_VERSION=$version" <<<"$release_env" ||
  die "deploy/release.env din $tag nu are APP_VERSION=$version. Tag-ul nu a fost făcut de release.sh."
grep -q '<' <<<"$release_env" && die "deploy/release.env din $tag are valori de completat. Tag-ul nu a fost făcut de release.sh."

say "Iau notele din CHANGELOG.md ($tag)"
git show "$tag:CHANGELOG.md" |
  awk -v h="## [$version]" 'index($0, h) == 1 { on = 1; next } /^## / { on = 0 } on' >"$work/notes.md"
grep -Eq '^[[:space:]]*[^[:space:]#]' "$work/notes.md" ||
  die "CHANGELOG.md din $tag nu are o secțiune cu conținut pentru $version."

if gh release view "$tag" --repo "$repo" >/dev/null 2>&1; then
  die "Release-ul $tag există deja pe GitHub. Un release publicat nu se suprascrie."
fi

say "Construiesc arhiva $asset (folderul deploy/ din $tag, fără teste)"
git archive --format=tar "$tag" deploy ':(exclude)deploy/tests' | gzip -n >"$work/$asset"
mkdir "$work/check"
tar -xzf "$work/$asset" -C "$work/check"
[ -x "$work/check/deploy/install.sh" ] || die "Arhiva nu conține deploy/install.sh executabil."
[ -f "$work/check/deploy/compose.coolify.yml" ] || die "Arhiva nu conține deploy/compose.coolify.yml."
[ -x "$work/check/deploy/coolify-compose.sh" ] || die "Arhiva nu conține deploy/coolify-compose.sh executabil."
node scripts/release/scan-terms.mjs "$work/check" >"$work/scan.log" 2>&1 || {
  cat "$work/scan.log" >&2
  die "Arhiva a găsit termeni interziși sau scanarea a eșuat. Nu public nimic."
}

say "Creez release-ul $tag pe $repo"
gh release create "$tag" "$work/$asset" --repo "$repo" --verify-tag --title "$version" --notes-file "$work/notes.md" >/dev/null ||
  die "Crearea release-ului $tag a eșuat. Verificați pe GitHub (Releases) și ștergeți un release parțial înainte de a repeta."

asset_id="$(gh api "repos/$repo/releases/tags/$tag" -q ".assets[] | select(.name == \"$asset\") | .id")"
asset_url="https://api.github.com/repos/$repo/releases/assets/$asset_id"
[ -n "$asset_id" ] || die "Release-ul $tag este creat, dar nu găsesc arhiva $asset în el. Verificați pe GitHub."

say "Gata: release-ul $tag este publicat."
echo "Adresa arhivei pentru clienți (descărcare cu token, vezi ghidul de instalare):"
echo "$asset_url"
