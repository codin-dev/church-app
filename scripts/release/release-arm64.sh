#!/usr/bin/env bash
# Adds linux/arm64 to a version that is already published: REGISTRY=<host>/<owner> scripts/release/release-arm64.sh <X.Y.Z>
# Run it after release.sh (the Intel/AMD release) of the same version, on an Arm machine (the Arm workflow does).
# Order: checks (version, registry name, tag vX.Y.Z, both images published) -> build both images (linux/arm64) from
# an archive of the tag -> push <image>:X.Y.Z-arm64 -> merge <image>:X.Y.Z (the amd64 image already
# there) and the arm64 one into one multi-arch <image>:X.Y.Z. Nothing is pushed before every build passed.
# An image whose :X.Y.Z already has arm64 is left alone; if both have it, the script says so and stops.
# You must already be logged in to the registry (docker login); the script never logs in.
# Env: REGISTRY (required, lowercase host/owner).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
cd "$root"

die() { echo "Eroare: $*" >&2; exit 1; }
say() { echo "==> $*"; }

usage() { echo "Folosire: REGISTRY=<registry>/<organizație> $0 <X.Y.Z>" >&2; exit 2; }
[ "$#" -eq 1 ] || usage
version="$1"
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] ||
  die "Versiunea \"$version\" nu este semver (X.Y.Z, de exemplu 1.2.3)."

registry="${REGISTRY:-}"
host_re='[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]+)?'
seg_re='[a-z0-9]+([._-][a-z0-9]+)*'
[[ "$registry" =~ ^${host_re}(/${seg_re})+$ ]] ||
  die "REGISTRY lipsește sau nu are forma <gazdă>/<organizație> cu litere mici (ex.: ghcr.io/organizatie). Valoarea nu poate fi un text de umplutură."
tag="v$version"
bases=("$registry/church-app-backend" "$registry/church-app-frontend")

work="$(mktemp -d "${TMPDIR:-/tmp}/release-arm64.XXXXXX")"
trap 'rm -rf "$work"' EXIT

say "Verific tag-ul $tag"
git rev-parse -q --verify "refs/tags/$tag^{commit}" >/dev/null ||
  die "Tag-ul git $tag nu există. Versiunea $version trebuie publicată întâi cu fluxul Intel/AMD (release.sh), iar tag-ul adus local (git fetch --tags)."

say "Verific că imaginile $version (amd64) sunt publicate"
todo=()
for base in "${bases[@]}"; do
  image="$base:$version"
  docker manifest inspect "$image" >/dev/null 2>&1 ||
    die "Imaginea $image nu există în registry. Publicați întâi versiunea $version cu fluxul Intel/AMD (release.sh), apoi rulați din nou."
  if docker buildx imagetools inspect "$image" 2>/dev/null | grep -q 'linux/arm64'; then
    say "$image are deja arm64; nu o ating."
  else
    todo+=("$base")
  fi
done
if [ "${#todo[@]}" -eq 0 ]; then
  say "Versiunea $version are deja arm64 pe ambele imagini. Nu am schimbat nimic."
  exit 0
fi

say "Construiesc imaginile (linux/arm64) din arhiva tag-ului $tag"
mkdir "$work/src"
git archive "refs/tags/$tag" | tar -x -C "$work/src"
labels=(--label "org.opencontainers.image.version=$version")
origin_url="$(git config --get remote.origin.url || true)"
if [[ "$origin_url" =~ ^(https://|git@|ssh://git@)github\.com[:/]([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$ ]]; then
  repo_name="${BASH_REMATCH[3]%.git}"
  labels+=(--label "org.opencontainers.image.source=https://github.com/${BASH_REMATCH[2]}/$repo_name")
fi
update_feed_url="${UPDATE_FEED_URL:-}"
[ -n "$update_feed_url" ] || echo "UPDATE_FEED_URL lipsește: imaginea nu va anunța versiunile noi." >&2
copy_geodata() (
  local container
  container="$(docker create --pull=always --platform linux/amd64 "$1")" || exit 1
  trap 'docker rm "$container" >/dev/null' EXIT
  docker cp "$container:/app/geodata/romania.sqlite" "$work/src/backend/geodata/romania.sqlite"
)

for base in "${todo[@]}"; do
  name="${base##*/}"; dir="${name#church-app-}"
  extra=()
  if [ "$dir" = backend ]; then
    # Only the backend image bundles the changelog and knows the update feed address
    cp "$work/src/CHANGELOG.md" "$work/src/backend/CHANGELOG.md"
    extra=(--build-arg "UPDATE_FEED_URL=$update_feed_url")
    if [ -f "$work/src/backend/scripts/prepare-geodata.sh" ]; then
      extra+=(--build-arg REQUIRE_GEODATA=1)
      copy_geodata "$base:$version" || die "Nu am putut copia indexul offline de adrese din imaginea amd64."
    fi
  fi
  docker build --platform linux/arm64 --build-arg "APP_VERSION=$version" ${extra[@]+"${extra[@]}"} "${labels[@]}" -t "$base:$version-arm64" "$work/src/$dir" ||
    die "Construirea imaginii $name (arm64) a eșuat. Nu public nimic."
  arch="$(docker image inspect --format '{{.Architecture}}' "$base:$version-arm64")" || die "Nu pot inspecta imaginea $base:$version-arm64."
  [ "$arch" = "arm64" ] || die "Imaginea $base:$version-arm64 nu este arm64 (este \"$arch\"). Nu public nimic."
done

say "Public imaginile arm64"
for base in "${todo[@]}"; do
  docker push "$base:$version-arm64" || die "Publicarea $base:$version-arm64 a eșuat. Versiunea $version (amd64) nu s-a schimbat. În registry poate rămâne o etichetă $version-arm64 parțială: se suprascrie la rularea următoare. Rulați din nou."
done

say "Unesc amd64 și arm64 sub aceeași etichetă $version"
done_list=""
for base in "${todo[@]}"; do
  docker buildx imagetools create -t "$base:$version" "$base:$version" "$base:$version-arm64" ||
    die "Nu am putut uni $base:$version cu arm64. Imaginile $version-arm64 ARE deja publicate; ${done_list:-nicio imagine nu a fost unită încă}. Recuperare: rulați din nou scriptul (sare peste imaginile care au deja arm64 și le unește pe celelalte)."
  done_list="$done_list $base:$version a fost unită;"
done

say "Gata: versiunea $version are acum linux/amd64 și linux/arm64."
