#!/usr/bin/env bash
# One-command install: sudo ./deploy/install.sh [--from-source] [--ip <ipv4>]
# The registry key is read from the prompt or from REGISTRY_KEY, never from an argument.
# Safe to run again: an existing .env keeps every secret, running services are not touched.
#
# Options: --new-code issues a new setup code when the first one was already shown.
# Test hooks (environment only): INSTALL_SKIP_CHECKS (comma list of root,os,memory,disk,ports),
# INSTALL_OS_RELEASE, INSTALL_MEM_KB, INSTALL_DISK_KB, INSTALL_UID, INSTALL_IP_LOOKUP_URL, INSTALL_TTY,
# INSTALL_HEALTH_SECONDS, WAIT_STEP_SECONDS, HTTP_PORT, HTTPS_PORT, CHURCH_PROJECT, REGISTRY_USER.
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$DEPLOY_DIR/lib.sh"

FROM_SOURCE=0
NEW_CODE=0
REGISTRY_KEY="${REGISTRY_KEY:-}"
TTY_DEVICE="${INSTALL_TTY:-/dev/tty}"
SHOWN_MARKER="$DEPLOY_DIR/.setup-code-shown"
SERVER_IP=""
HTTP_PORT="${HTTP_PORT:-80}"
HTTPS_PORT="${HTTPS_PORT:-443}"
TMP_FILES=()

cleanup() {
  local file
  for file in ${TMP_FILES[@]+"${TMP_FILES[@]}"}; do rm -f "$file"; done
}

skip_check() { case ",${INSTALL_SKIP_CHECKS:-}," in *",$1,"*) return 0 ;; esac; return 1; }

usage() {
  say "Utilizare: sudo ./deploy/install.sh [--from-source] [--ip <adresa IPv4>] [--new-code]"
  say "  --from-source   construiește imaginile din codul local, fără cheie de acces"
  say "  --ip            adresa publică a serverului (altfel este căutată automat)"
  say "  --new-code      emite un cod de configurare nou, dacă asistentul nu este încheiat"
}

valid_ipv4() {
  local ip="$1" part
  [[ "$ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  local IFS=.
  for part in $ip; do [ "$((10#$part))" -le 255 ] || return 1; done
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --from-source) FROM_SOURCE=1 ;;
      --new-code) NEW_CODE=1 ;;
      --ip)
        [ $# -ge 2 ] || die "Opțiunea --ip cere o adresă."
        SERVER_IP="$2"; shift ;;
      -h|--help) usage; exit 0 ;;
      *) usage >&2; die "Opțiune necunoscută: $1" ;;
    esac
    shift
  done
  if [ -n "$SERVER_IP" ] && ! valid_ipv4 "$SERVER_IP"; then die "Adresa IP nu este validă: $SERVER_IP"; fi
}

# ---- system checks (nothing is changed here) ----

check_root() {
  skip_check root && return 0
  [ "${INSTALL_UID:-$(id -u)}" -eq 0 ] || die "Instalarea cere drepturi de administrator. Rulați: sudo ./deploy/install.sh"
}

check_os() {
  skip_check os && return 0
  local file="${INSTALL_OS_RELEASE:-/etc/os-release}" id version
  [ -r "$file" ] || die "Sistem necunoscut: nu pot citi $file. Sunt acceptate Ubuntu 22.04+ și Debian 12+."
  id="$(. "$file"; printf '%s' "${ID:-}")"
  version="$(. "$file"; printf '%s' "${VERSION_ID:-0}")"
  local minimum
  case "$id" in
    ubuntu) minimum="22.04" ;;
    debian) minimum="12" ;;
    *) die "Sistem neacceptat: ${id:-necunoscut} $version. Sunt acceptate Ubuntu 22.04+ și Debian 12+." ;;
  esac
  [ "$(printf '%s\n%s\n' "$minimum" "$version" | sort -V | head -n 1)" = "$minimum" ] ||
    die "Versiune prea veche: $id $version. Sunt acceptate Ubuntu 22.04+ și Debian 12+."
}

check_memory() {
  skip_check memory && return 0
  local kb="${INSTALL_MEM_KB:-$(awk '/^MemTotal:/ { print $2 }' /proc/meminfo 2>/dev/null || echo 0)}"
  # 2 GB machines report a little under 2 GiB
  [ "$kb" -ge 1900000 ] || die "Memorie insuficientă: $((kb / 1024)) MB. Sunt necesari cel puțin 2 GB."
}

check_disk() {
  skip_check disk && return 0
  local kb="${INSTALL_DISK_KB:-$(df -Pk "$DEPLOY_DIR" | awk 'NR==2 { print $4 }')}"
  [ "$kb" -ge 10485760 ] || die "Spațiu liber insuficient: $((kb / 1048576)) GB. Sunt necesari cel puțin 10 GB."
}

port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

check_ports() {
  skip_check ports && return 0
  # A second run finds its own proxy on these ports, which is fine
  if [ -f "$DEPLOY_DIR/.env" ] && [ -n "$(compose ps --status running -q caddy 2>/dev/null || true)" ]; then return 0; fi
  local port
  for port in "$HTTP_PORT" "$HTTPS_PORT"; do
    ! port_busy "$port" || die "Portul $port este ocupat de alt program. Opriți-l (de exemplu un alt server web) și rulați din nou."
  done
}

# curl and openssl are missing on a minimal Debian; ca-certificates is needed for https downloads
ensure_tools() {
  local missing=() tool
  for tool in curl openssl; do command -v "$tool" >/dev/null 2>&1 || missing+=("$tool"); done
  [ ${#missing[@]} -gt 0 ] || return 0
  say "Instalez ${missing[*]}..."
  { apt-get update -qq && apt-get install -y curl ca-certificates openssl; } >/dev/null 2>&1 ||
    die "Nu am putut instala ${missing[*]}. Instalați-le manual (apt-get install curl ca-certificates openssl) și rulați din nou."
  for tool in "${missing[@]}"; do
    command -v "$tool" >/dev/null 2>&1 || die "Nu am putut instala $tool. Instalați-l manual și rulați din nou."
  done
}

# ---- Docker ----

ensure_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    say "Instalez Docker cu scriptul oficial..."
    local script
    script="$(mktemp)"; TMP_FILES+=("$script")
    curl -fsSL https://get.docker.com -o "$script" || die "Nu pot descărca scriptul oficial Docker. Verificați conexiunea la internet."
    sh "$script" >/dev/null || die "Instalarea Docker a eșuat."
  fi
  docker compose version >/dev/null 2>&1 || die "Docker Compose lipsește. Instalați pluginul docker-compose-plugin și rulați din nou."
  docker info >/dev/null 2>&1 || die "Docker nu răspunde. Porniți serviciul (sudo systemctl start docker) și rulați din nou."
}

# A database volume without .env means an earlier install lost its state file: new secrets would not open it
refuse_orphan_database() {
  [ -f "$DEPLOY_DIR/.env" ] && return 0
  local volume="${PROJECT_NAME}_postgres_data"
  docker volume inspect "$volume" >/dev/null 2>&1 || return 0
  # manage.sh restore cannot help here: it needs this .env, and it never replaces DB_* from an archive
  # compose down cannot be offered: without .env it stops at the required variables of compose.yml. The project label
  # finds the containers instead, and xargs -r does nothing when there are none.
  warn "Există deja o bază de date a unei instalări anterioare (volumul $volume), dar fișierul .env lipsește din $DEPLOY_DIR."
  warn "Nu generez chei noi peste ea: baza de date nu s-ar mai putea deschide cu ele. Ce puteți face:"
  warn "  1. Puneți înapoi .env-ul vechi în $DEPLOY_DIR: copiați-l din folderul instalării anterioare (de exemplu un alt folder deploy/ de pe acest server) sau din locul unde l-ați păstrat, faceți-l privat (chmod 600 .env), apoi rulați din nou install.sh."
  warn "  2. Dacă nu îl mai aveți, dar aveți o copie de siguranță: fișierul secrets.env din arhivă conține cheile (inclusiv DB_USER și DB_PASSWORD). Contactați furnizorul pentru refacerea fișierului .env."
  warn "  3. Doar dacă datele nu mai sunt necesare: ștergeți containerele instalării (docker ps -aq --filter label=com.docker.compose.project=$PROJECT_NAME | xargs -r docker rm -f), apoi volumul cu: docker volume rm $volume. ATENȚIE: aceasta șterge definitiv toate datele din baza de date. Apoi rulați din nou install.sh."
  exit 1
}

# ---- state file ----

env_value() { [ -f "$DEPLOY_DIR/.env" ] && sed -n "s/^$1=//p" "$DEPLOY_DIR/.env" | head -n 1 || true; }

# /dev/tty can exist and be readable with no terminal attached (a container, cron): opening it is the real test
terminal_available() { [ -r "$TTY_DEVICE" ] && { : <"$TTY_DEVICE"; } 2>/dev/null; }

lookup_ip() {
  local ip
  ip="$(curl -fsS --max-time 10 "${INSTALL_IP_LOOKUP_URL:-https://api.ipify.org}" 2>/dev/null | tr -d '[:space:]' || true)"
  if valid_ipv4 "$ip" 2>/dev/null; then printf '%s' "$ip"; return 0; fi
  terminal_available || return 1
  warn "Nu am putut afla adresa publică a serverului."
  printf 'Introduceți adresa IP a serverului: ' >&2
  read -r ip <"$TTY_DEVICE" || return 1
  valid_ipv4 "$ip" || return 1
  printf '%s' "$ip"
}

resolve_release() {
  # Sets REGISTRY and APP_VERSION for this install
  REGISTRY="$(env_value REGISTRY)"; APP_VERSION="$(env_value APP_VERSION)"
  if [ "$FROM_SOURCE" -eq 1 ]; then
    if [ -z "$APP_VERSION" ]; then
      APP_VERSION="source-$(git -C "$DEPLOY_DIR" rev-parse --short HEAD 2>/dev/null || echo local)"
    fi
    return 0
  fi
  if [ -z "$APP_VERSION" ] && [ -f "$DEPLOY_DIR/release.env" ]; then
    REGISTRY="$(sed -n 's/^REGISTRY=//p' "$DEPLOY_DIR/release.env" | head -n 1)"
    APP_VERSION="$(sed -n 's/^APP_VERSION=//p' "$DEPLOY_DIR/release.env" | head -n 1)"
  fi
  # A value in angle brackets is the placeholder of a source checkout, not a release
  case "$REGISTRY$APP_VERSION" in *"<"*) REGISTRY=""; APP_VERSION="" ;; esac
  [ -n "$REGISTRY" ] && [ -n "$APP_VERSION" ] ||
    die "Lipsește versiunea de instalat (deploy/release.env are valori de umplutură sau lipsește). Folosiți --from-source sau descărcați o etichetă de versiune (release tag) de la furnizor."
}

image_name() { printf '%s/church-app-%s:%s' "${REGISTRY:-local}" "$1" "$APP_VERSION"; }

images_present() {
  docker image inspect "$(image_name backend)" >/dev/null 2>&1 && docker image inspect "$(image_name frontend)" >/dev/null 2>&1
}

# Asked at the very start, before anything is installed. Only needed when the images must be downloaded.
ask_key() {
  [ "$FROM_SOURCE" -eq 0 ] || return 0
  if command -v docker >/dev/null 2>&1 && images_present; then return 0; fi
  if [ -z "$REGISTRY_KEY" ]; then
    terminal_available || die "Cheia de acces lipsește. Setați REGISTRY_KEY sau rulați într-un terminal."
    printf 'Cheia de acces la imagini: ' >&2
    read -rs REGISTRY_KEY <"$TTY_DEVICE" || die "Nu am primit cheia de acces."
    printf '\n' >&2
  fi
  [ -n "$REGISTRY_KEY" ] || die "Cheia de acces este goală."
}

registry_login() {
  local errors
  errors="$(mktemp)"; TMP_FILES+=("$errors")
  if ! printf '%s' "$REGISTRY_KEY" | docker login "${REGISTRY%%/*}" -u "${REGISTRY_USER:-church-client}" --password-stdin >/dev/null 2>"$errors"; then
    if grep -qiE 'unauthorized|denied|incorrect|invalid|401|403' "$errors"; then
      die "Cheia de acces a fost refuzată. Nu s-a pornit nimic. Verificați cheia primită și rulați din nou."
    fi
    die "Nu pot contacta registry-ul ${REGISTRY%%/*}. Verificați conexiunea la internet și rulați din nou."
  fi
}

# Build output goes to a temporary file; only its tail is shown when the build fails
build_image() {
  local log
  log="$(mktemp)"; TMP_FILES+=("$log")
  build_source_image "$1" "$(image_name "$1")" >"$log" 2>&1 || {
    tail -n 15 "$log" >&2
    die "Construirea imaginii $1 a eșuat."
  }
}

get_images() {
  images_present && return 0
  if [ "$FROM_SOURCE" -eq 1 ]; then
    say "Construiesc imaginile din codul local (durează câteva minute)..."
    prepare_source_geodata || die "Pregătirea indexului offline de adrese a eșuat."
    build_image backend
    build_image frontend
  else
    [ -n "$REGISTRY_KEY" ] && registry_login
    say "Descarc imaginile versiunii $APP_VERSION..."
    docker pull -q "$(image_name backend)" >/dev/null || die "Nu pot descărca imaginea backend. Verificați conexiunea și cheia."
    docker pull -q "$(image_name frontend)" >/dev/null || die "Nu pot descărca imaginea frontend. Verificați conexiunea și cheia."
  fi
}

generate_vapid() {
  local pair
  pair="$(docker run --rm --entrypoint node "$(image_name backend)" -e \
    "const k=require('web-push').generateVAPIDKeys();console.log(k.publicKey+' '+k.privateKey)")" ||
    die "Nu pot genera cheile pentru notificări."
  NEW_VAPID_PUBLIC_KEY="${pair%% *}"; NEW_VAPID_PRIVATE_KEY="${pair##* }"
  [ -n "$NEW_VAPID_PUBLIC_KEY" ] && [ -n "$NEW_VAPID_PRIVATE_KEY" ] || die "Cheile pentru notificări sunt goale."
}

# True when every generated value already exists in .env
env_complete() {
  local key
  for key in DB_PASSWORD JWT_SECRET JWT_REFRESH_SECRET EMAIL_SETTINGS_ENCRYPTION_KEY \
    PUBLIC_CERTIFICATE_VERIFICATION_SECRET VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY PUBLIC_URL SERVER_PUBLIC_IP APP_VERSION; do
    [ -n "$(env_value "$key")" ] || return 1
  done
}

write_env() {
  local template="$DEPLOY_DIR/.env.example" fresh=1 tmp
  [ -f "$DEPLOY_DIR/.env" ] && { template="$DEPLOY_DIR/.env"; fresh=0; }
  NEW_DB_PASSWORD="$(openssl rand -hex 24)"
  NEW_JWT_SECRET="$(openssl rand -hex 32)"
  NEW_JWT_REFRESH_SECRET="$(openssl rand -hex 32)"
  NEW_EMAIL_SETTINGS_ENCRYPTION_KEY="$(openssl rand -hex 32)"
  NEW_PUBLIC_CERTIFICATE_VERIFICATION_SECRET="$(openssl rand -hex 32)"
  if [ -z "$(env_value VAPID_PUBLIC_KEY)" ] || [ -z "$(env_value VAPID_PRIVATE_KEY)" ]; then
    generate_vapid
    # One half missing would break the pair: both are replaced together
    NEW_FORCE_VAPID=1
  fi
  NEW_REGISTRY="$REGISTRY"; NEW_APP_VERSION="$APP_VERSION"
  NEW_SERVER_PUBLIC_IP="$SERVER_IP"
  local url="http://$SERVER_IP"
  [ "$HTTP_PORT" = "80" ] || url="$url:$HTTP_PORT"
  NEW_PUBLIC_URL="$url"
  umask 077
  tmp="$(mktemp "$DEPLOY_DIR/.env.XXXXXX")"; TMP_FILES+=("$tmp")
  # Values travel in the environment of awk, never in its arguments
  NEW_FORCE_VAPID="${NEW_FORCE_VAPID:-0}" \
  NEW_DB_PASSWORD="$NEW_DB_PASSWORD" NEW_JWT_SECRET="$NEW_JWT_SECRET" NEW_JWT_REFRESH_SECRET="$NEW_JWT_REFRESH_SECRET" \
  NEW_EMAIL_SETTINGS_ENCRYPTION_KEY="$NEW_EMAIL_SETTINGS_ENCRYPTION_KEY" \
  NEW_PUBLIC_CERTIFICATE_VERIFICATION_SECRET="$NEW_PUBLIC_CERTIFICATE_VERIFICATION_SECRET" \
  NEW_VAPID_PUBLIC_KEY="${NEW_VAPID_PUBLIC_KEY:-}" NEW_VAPID_PRIVATE_KEY="${NEW_VAPID_PRIVATE_KEY:-}" \
  NEW_REGISTRY="$NEW_REGISTRY" NEW_APP_VERSION="$NEW_APP_VERSION" NEW_SERVER_PUBLIC_IP="$NEW_SERVER_PUBLIC_IP" NEW_PUBLIC_URL="$NEW_PUBLIC_URL" \
  awk -F= '
    /^[A-Z_]+=/ {
      key = $1; value = substr($0, length(key) + 2); fresh = ENVIRON["NEW_" key]
      force = (ENVIRON["NEW_FORCE_VAPID"] == "1" && key ~ /^VAPID_/)
      if (fresh != "" && (value == "" || force)) { print key "=" fresh; next }
    }
    { print }
  ' "$template" > "$tmp"
  if [ "$fresh" -eq 1 ]; then
    {
      [ "$FROM_SOURCE" -eq 1 ] && printf 'COMPOSE_FILE=compose.yml:compose.source.yml\n'
      [ "$HTTP_PORT" = "80" ] || printf 'HTTP_PORT=%s\n' "$HTTP_PORT"
      [ "$HTTPS_PORT" = "443" ] || printf 'HTTPS_PORT=%s\n' "$HTTPS_PORT"
    } >> "$tmp"
  fi
  chmod 600 "$tmp"
  mv "$tmp" "$DEPLOY_DIR/.env"
  # A new install has a new database: an old "code shown" note must not hide its first code
  [ "$fresh" -eq 0 ] || rm -f "$SHOWN_MARKER"
}

# ---- start and report ----

start_stack() {
  if [ "$(compose ps --status running -q 2>/dev/null | wc -l | tr -d ' ')" -ge 4 ]; then return 0; fi
  say "Pornesc serviciile..."
  compose up -d >/dev/null || die "Serviciile nu au pornit. Detalii: docker compose -p $PROJECT_NAME logs"
}

backend_exec() { compose exec -T backend "$@"; }

# The address people use now: the domain saved by the wizard wins over PUBLIC_URL in .env
effective_url() {
  local url
  url="$(backend_exec node dist/scripts/public-url.js 2>/dev/null | sed -n 's/^ADRESA=//p' | tr -d '[:space:]' || true)"
  if [ -z "$url" ]; then
    warn "Nu am putut afla adresa curentă de la aplicație; arăt adresa din .env, care poate fi veche dacă ați configurat un domeniu."
    url="$(env_value PUBLIC_URL)"
  fi
  printf '%s' "$url"
}

report() {
  local url status code line
  url="$(effective_url)"
  status="$(backend_exec wget -q -O - http://127.0.0.1:3000/api/v1/setup/status 2>/dev/null || true)"
  if printf '%s' "$status" | grep -q '"required":false'; then
    say "Aplicația este deja instalată și configurată."
    say "Deschideți: $url"
    return 0
  fi
  if printf '%s' "$status" | grep -q '"adminExists":true'; then
    say "Instalarea este pornită, contul de administrator există deja."
    say "Continuați configurarea: $url/setup"
    return 0
  fi
  if [ -f "$SHOWN_MARKER" ] && [ "$NEW_CODE" -eq 0 ]; then
    say "Codul a fost deja afișat. Pentru un cod nou: sudo ./deploy/install.sh --new-code"
    say "Deschideți: $url/setup"
    return 0
  fi
  line="$(backend_exec node dist/scripts/setup-code.js 2>/dev/null || true)"
  code="$(printf '%s' "$line" | sed -n 's/^Cod de configurare: //p' | tr -d '[:space:]')"
  [ -n "$code" ] || die "Aplicația rulează, dar nu am putut genera codul de configurare. Încercați din nou peste un minut."
  say "Instalarea s-a încheiat."
  say "Deschideți: $url/setup?code=$code"
  # After the print: a dropped connection must not lose a code that was never seen
  (umask 077; : > "$SHOWN_MARKER") 2>/dev/null || warn "Nu am putut nota afișarea codului; la următoarea rulare va fi emis un cod nou."
}

main() {
  parse_args "$@"
  check_root
  acquire_lock
  trap cleanup EXIT
  refuse_while_update_pending
  local first_install=1
  [ -f "$DEPLOY_DIR/.env" ] && first_install=0
  check_os
  if [ "$first_install" -eq 1 ]; then check_memory; check_disk; fi
  check_ports
  ensure_tools
  # A plain re-run after --from-source stays in source mode
  if grep -qs '^COMPOSE_FILE=.*compose\.source\.yml' "$DEPLOY_DIR/.env"; then FROM_SOURCE=1; fi
  resolve_release
  ask_key
  ensure_docker
  [ "$first_install" -eq 0 ] || refuse_orphan_database
  if [ -f "$DEPLOY_DIR/.env" ] && [ -n "$(env_value SERVER_PUBLIC_IP)" ]; then
    SERVER_IP="$(env_value SERVER_PUBLIC_IP)"
  elif [ -z "$SERVER_IP" ]; then
    SERVER_IP="$(lookup_ip)" || die "Adresa serverului lipsește. Rulați din nou cu: --ip <adresa IPv4>"
  fi
  get_images
  env_complete || write_env
  load_env
  start_stack
  say "Aștept pornirea aplicației..."
  wait_healthy "${INSTALL_HEALTH_SECONDS:-180}" || die "Aplicația nu a devenit sănătoasă în timp util. Detalii: docker compose -p $PROJECT_NAME logs backend"
  report
}

main "$@"
