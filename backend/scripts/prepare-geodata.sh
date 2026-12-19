#!/usr/bin/env bash
set -euo pipefail

backend="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
index="$backend/geodata/romania.sqlite"
[[ ! -s "$index" ]] || exit 0

work="$(mktemp -d "$backend/geodata/.prepare.XXXXXX")"
trap 'rm -rf "$work"' EXIT

curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' \
  --connect-timeout 15 --max-time 300 --retry 4 --retry-connrefused --retry-max-time 240 \
  --output "$work/romania.osm.pbf" \
  https://download.geofabrik.de/europe/romania/romania-latest.osm.pbf

cp "$backend/scripts/build-geocoding-index.py" "$work/"
docker build --file "$backend/Dockerfile.geodata" --output "type=local,dest=$work/index" "$work"
test -s "$work/index/romania.sqlite"
mv -f "$work/index/romania.sqlite" "$index"
