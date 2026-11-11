#!/usr/bin/env bash
# Prints compose.coolify.yml ready to paste into Coolify (New Resource -> Docker Compose Empty): the image
# registry and the release version come from release.env next to this script (RELEASE_ENV_FILE overrides the
# path, for tests). Only the file goes to stdout; a refusal goes to stderr with nothing on stdout.
#   bash deploy/coolify-compose.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
release_env="${RELEASE_ENV_FILE:-$here/release.env}"
compose="$here/compose.coolify.yml"

die() { echo "Eroare: $*" >&2; exit 1; }

[ -f "$release_env" ] || die "Lipsește $release_env. Folosiți folderul deploy/ din arhiva unei versiuni publicate."
[ -f "$compose" ] || die "Lipsește $compose lângă acest script."

# Read, never sourced: the file only holds NAME=value lines
value_of() { sed -n "s/^$1=//p" "$release_env" | tail -n 1; }
registry="$(value_of REGISTRY)"
version="$(value_of APP_VERSION)"

grep -q '<' "$release_env" &&
  die "$release_env are valori de completat (de exemplu <registry>). Folosiți folderul deploy/ din arhiva unei versiuni publicate."
[[ "$registry" =~ ^[A-Za-z0-9][A-Za-z0-9._:/-]*$ ]] ||
  die "REGISTRY din $release_env lipsește sau nu este o adresă de registru (de exemplu ghcr.io/exemplu)."
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] ||
  die "APP_VERSION din $release_env lipsește sau nu este o versiune X.Y.Z (de exemplu 1.2.3)."

# Both values are checked above: neither can hold the | delimiter or a sed special character
sed -e "s|@@REGISTRY@@|$registry|g" -e "s|@@APP_VERSION@@|$version|g" "$compose"
