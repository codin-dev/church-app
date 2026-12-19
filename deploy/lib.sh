#!/usr/bin/env bash
# Shared helpers for the deploy scripts. Source it, do not run it.
# The sourcing script sets DEPLOY_DIR (the folder that holds compose.yml and .env) first.
# Messages for people are in Romanian, everything else in English.

PROJECT_NAME="${CHURCH_PROJECT:-church-app}"

say() { printf '%s\n' "$*"; }
warn() { printf '%s\n' "$*" >&2; }
die() { warn "$*"; exit 1; }

prepare_source_geodata() {
  local script="$DEPLOY_DIR/../backend/scripts/prepare-geodata.sh"
  [ -f "$script" ] || return 0
  say "Pregătesc indexul offline de adrese..."
  bash "$script" 9>&-
}

build_source_image() {
  local service="$1" image="$2"
  local -a geodata_args=()
  if [ "$service" = backend ] && [ -f "$DEPLOY_DIR/../backend/scripts/prepare-geodata.sh" ]; then
    geodata_args=(--build-arg REQUIRE_GEODATA=1)
  fi
  docker build -t "$image" ${geodata_args[@]+"${geodata_args[@]}"} "$DEPLOY_DIR/../$service"
}

# Loads .env into the environment of this script, as data: lines KEY=VALUE are read, nothing is evaluated, so
# $, &, ; and quotes inside a value stay as typed. One pair of surrounding quotes is removed, like Compose does.
load_env() {
  [ -f "$DEPLOY_DIR/.env" ] || die "Lipsește fișierul .env. Rulați mai întâi install.sh."
  local line key value
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    value="${line#*=}"
    if [[ "$value" =~ ^\"(.*)\"$ ]] || [[ "$value" =~ ^\'(.*)\'$ ]]; then value="${BASH_REMATCH[1]}"; fi
    export "$key=$value"
  done < "$DEPLOY_DIR/.env"
}

# docker compose for this stack (fd 9, the operation lock, is closed for it so it cannot outlive the lock). COMPOSE_FILE in .env (written for --from-source) picks the extra file.
compose() {
  (cd "$DEPLOY_DIR" && docker compose -p "$PROJECT_NAME" "$@" 9>&-)
}

# The app user of the backend image; archives and uploads belong to it
APP_UID=1001

# A tool in a throwaway container of the backend image, as the app user. It works whether the backend runs, is
# stopped or crash-loops, and needs no running container (the database must be up for tools that use it).
backend_tool() { local tool="$1"; shift; compose run --rm --no-deps -T -u "$APP_UID" --entrypoint "$tool" backend "$@"; }

# Free space in KB where Docker keeps its volumes (the install folder when that is not known); empty when unknown
disk_free_kb() {
  local root
  root="$(docker info --format '{{.DockerRootDir}}' 2>/dev/null || true)"
  [ -d "$root" ] || root="$DEPLOY_DIR"
  df -Pk "$root" 2>/dev/null | awk 'NR==2 { print $4 }' || true
}

# An update that was interrupted or whose rollback failed leaves STATE=running: starting the app could serve a mixed state
refuse_while_update_pending() {
  [ "$(sed -n 's/^STATE=//p' "$DEPLOY_DIR/.update-state" 2>/dev/null | head -n 1)" = "running" ] || return 0
  die "O actualizare nu s-a terminat (vezi $DEPLOY_DIR/.update-state), iar datele pot fi într-o stare mixtă. Nu pornesc aplicația. Rulați mai întâi: manage.sh rollback"
}

# Waits until the container of a service (default backend) reports healthy. Polls until then; returns 1 when the time runs out first.
wait_healthy() {
  local seconds="${1:-120}" service="${2:-backend}" waited=0 id status
  while [ "$waited" -lt "$seconds" ]; do
    id="$(compose ps -q "$service" 2>/dev/null | head -n 1 || true)"
    if [ -n "$id" ]; then
      status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)"
      [ "$status" = "healthy" ] && return 0
    fi
    sleep "${WAIT_STEP_SECONDS:-3}"
    waited=$((waited + ${WAIT_STEP_SECONDS:-3}))
  done
  return 1
}

# One operation at a time per stack. The lock is an flock on a file descriptor of this process, so it is
# released by the system when the process ends, however it ends. Needs util-linux flock (Debian and Ubuntu).
acquire_lock() {
  command -v flock >/dev/null 2>&1 || die "Lipsește comanda flock (pachetul util-linux)."
  exec 9>"$DEPLOY_DIR/.lock"
  flock -n 9 || die "Altă operație rulează deja pe acest server. Așteptați să se termine și încercați din nou."
}
