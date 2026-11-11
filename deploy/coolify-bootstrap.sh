#!/usr/bin/env bash
# Prepares an empty Ubuntu/Debian server for church-app on Coolify, in one command:
#   sudo bash deploy/coolify-bootstrap.sh            checks, Coolify with its first account, registry login,
#                                                    firewall, the compose file to paste, the next steps
#   bash deploy/coolify-bootstrap.sh --print-compose prints the compose file again (no root needed)
# Every value the person types is read from the terminal, silently for the password and the key, and never
# reaches an argument list or the output: the Coolify account goes only into the environment of Coolify's
# installer, the key only to the stdin of docker login.
#
# Test hooks (environment only): BOOTSTRAP_UID, BOOTSTRAP_OS_RELEASE, BOOTSTRAP_MEM_KB, BOOTSTRAP_DISK_KB,
# BOOTSTRAP_ARCH, BOOTSTRAP_TTY, BOOTSTRAP_IP_LOOKUP_URL, COOLIFY_INSTALL_URL, COOLIFY_ENV_FILE, COOLIFY_CONTAINER,
# COOLIFY_DB_CONTAINER, COOLIFY_ACCOUNT_WAIT_SECONDS, WAIT_STEP_SECONDS, REGISTRY_USER,
# RELEASE_ENV_FILE (read by coolify-compose.sh).
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh disable=SC1091
. "$DEPLOY_DIR/lib.sh"

SELF="$DEPLOY_DIR/coolify-bootstrap.sh"
TTY_DEVICE="${BOOTSTRAP_TTY:-/dev/tty}"
COOLIFY_INSTALL_URL="${COOLIFY_INSTALL_URL:-https://cdn.coollabs.io/coolify/install.sh}"
COOLIFY_ENV_FILE="${COOLIFY_ENV_FILE:-/data/coolify/source/.env}"
# Container names from Coolify's own docker-compose.yml
COOLIFY_CONTAINER="${COOLIFY_CONTAINER:-coolify}"
COOLIFY_DB_CONTAINER="${COOLIFY_DB_CONTAINER:-coolify-db}"
# SSH, the site (80, 443), the Coolify dashboard (8000), its live updates (6001) and its web terminal (6002)
FIREWALL_PORTS=(22 80 443 8000 6001 6002)
SUPPORTED="Sunt acceptate Ubuntu 22.04+ și Debian 12+."

# ---- system checks (nothing is changed here) ----

check_root() {
  [ "${BOOTSTRAP_UID:-$(id -u)}" -eq 0 ] ||
    die "Pregătirea serverului cere drepturi de administrator. Rulați: sudo bash $SELF"
}

check_os() {
  local file="${BOOTSTRAP_OS_RELEASE:-/etc/os-release}" id version minimum
  [ -r "$file" ] || die "Sistem necunoscut: nu pot citi $file. $SUPPORTED"
  # shellcheck disable=SC1090
  id="$(. "$file"; printf '%s' "${ID:-}")"
  # shellcheck disable=SC1090
  version="$(. "$file"; printf '%s' "${VERSION_ID:-0}")"
  case "$id" in
    ubuntu) minimum="22.04" ;;
    debian) minimum="12" ;;
    *) die "Sistem neacceptat: ${id:-necunoscut} $version. $SUPPORTED" ;;
  esac
  [ "$(printf '%s\n%s\n' "$minimum" "$version" | sort -V | head -n 1)" = "$minimum" ] ||
    die "Versiune prea veche: $id $version. $SUPPORTED"
}

check_arch() {
  local arch="${BOOTSTRAP_ARCH:-$(uname -m)}"
  case "$arch" in
    x86_64|amd64|aarch64|arm64) ;;
    *) die "Tip de procesor neacceptat: $arch. Sunt acceptate serverele Intel/AMD (amd64) și ARM (arm64)." ;;
  esac
}

check_memory() {
  local kb="${BOOTSTRAP_MEM_KB:-$(awk '/^MemTotal:/ { print $2 }' /proc/meminfo 2>/dev/null || echo 0)}"
  # Machines sold as 2 or 4 GB report a little less
  [ "$kb" -ge 1900000 ] || die "Memorie insuficientă: $((kb / 1024)) MB. Sunt necesari cel puțin 2 GB."
  [ "$kb" -ge 3800000 ] ||
    warn "Atenție: serverul are $((kb / 1024)) MB de memorie. Merge, dar cu 4 GB Coolify și aplicația lucrează mai liniștit."
}

check_disk() {
  local kb="${BOOTSTRAP_DISK_KB:-$(df -Pk / | awk 'NR==2 { print $4 }')}"
  [ "$kb" -ge 20971520 ] || die "Spațiu liber insuficient: $((kb / 1048576)) GB. Sunt necesari cel puțin 20 GB."
}

check_curl() {
  command -v curl >/dev/null 2>&1 ||
    die "Lipsește comanda curl. Instalați-o (apt-get install curl ca-certificates) și rulați din nou."
}

# ---- questions (one terminal stream, opened once on fd 3) ----

open_terminal() {
  { exec 3<"$TTY_DEVICE"; } 2>/dev/null ||
    die "Nu găsesc un terminal pentru întrebări. Rulați comanda direct în fereastra conexiunii la server."
}

# ask <variable> <question> [silent]: the answer lands in the variable, never on the screen when silent
ask() {
  local reply
  printf '%s' "$2" >&2
  if [ "${3:-}" = "silent" ]; then
    IFS= read -rs -u 3 reply || { printf '\n' >&2; die "Nu am primit niciun răspuns."; }
    printf '\n' >&2
  else
    IFS= read -r -u 3 reply || { printf '\n' >&2; die "Nu am primit niciun răspuns."; }
  fi
  printf -v "$1" '%s' "$reply"
}

# The rules of Coolify's RootUserSeeder that can be checked here (it also refuses passwords found in public leaks
# and e-mail domains that do not exist; account_created catches those). A refused account leaves Coolify's
# sign-up page open to anyone, so the name and password are checked before the installer runs.
name_accepted() {
  local LC_ALL=C
  [[ "$1" =~ ^[A-Za-z0-9_\ -]{3,255}$ ]]
}

# Only symbols that reach /data/coolify/source/.env unchanged however Coolify's installer writes them (today it quotes
# the value and writes it with awk; the set also survives an unquoted line or a sed with | as separator and & in the
# replacement) and that its .env readers (Docker Compose, phpdotenv) take literally: no quotes, \, $, `, #, &, |, spaces.
PASSWORD_SYMBOLS='! @ % + = , . _ -'
password_strong() {
  local p="$1" LC_ALL=C
  [ "${#p}" -ge 8 ] && [[ "$p" =~ [a-z] ]] && [[ "$p" =~ [A-Z] ]] && [[ "$p" =~ [0-9] ]] &&
    [[ "$p" =~ [!@%+=,._-] ]] && [[ "$p" =~ ^[A-Za-z0-9!@%+=,._-]+$ ]]
}

ask_coolify_account() {
  say "Creez contul de administrator Coolify (cu el intrați prima dată în Coolify)."
  ask COOLIFY_NAME "Numele dumneavoastră (fără diacritice, de exemplu Stefan Popescu): "
  until name_accepted "$COOLIFY_NAME"; do
    warn "Coolify acceptă doar litere fără diacritice (ș, ț, ă, î, â), cifre, spații și cratimă, cel puțin 3 caractere."
    ask COOLIFY_NAME "Numele dumneavoastră (fără diacritice): "
  done
  ask COOLIFY_EMAIL "Adresa de e-mail: "
  until [[ "$COOLIFY_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; do
    ask COOLIFY_EMAIL "Adresa nu pare corectă (de exemplu nume@example.test). Adresa de e-mail: "
  done
  say "Coolify refuză parolele foarte folosite (cele din listele de parole furate). Alegeți una pe care nu o folosiți altundeva."
  say "Parola: cel puțin 8 caractere, cu literă mare, literă mică, cifră și un semn dintre: $PASSWORD_SYMBOLS"
  local confirm _
  for _ in 1 2 3; do
    ask COOLIFY_PASSWORD "Parola (nu se vede când scrieți): " silent
    if ! password_strong "$COOLIFY_PASSWORD"; then
      warn "Parola trebuie să aibă cel puțin 8 caractere, cu literă mare, literă mică, cifră și cel puțin un semn dintre: $PASSWORD_SYMBOLS (alte semne și spațiile nu sunt primite)."
      continue
    fi
    ask confirm "Scrieți parola încă o dată: " silent
    [ "$confirm" = "$COOLIFY_PASSWORD" ] && return 0
    warn "Cele două parole nu sunt la fel. Încercați din nou."
  done
  die "Nu am primit o parolă potrivită. Rulați din nou comanda."
}

ask_registry_key() {
  ask REGISTRY_KEY "Cheia de acces primită de la furnizor (nu se vede când scrieți): " silent
  [ -n "$REGISTRY_KEY" ] || die "Cheia de acces este goală."
}

# ---- changes on the server ----

coolify_running() {
  command -v docker >/dev/null 2>&1 &&
    [ "$(docker inspect -f '{{.State.Running}}' "$COOLIFY_CONTAINER" 2>/dev/null || true)" = "true" ]
}

coolify_env_value() { sed -n "s/^$1=//p" "$COOLIFY_ENV_FILE" 2>/dev/null | tail -n 1; }

# True once Coolify's database holds a user. The seeder runs while Coolify starts, so this waits for it.
account_created() {
  local seconds="${COOLIFY_ACCOUNT_WAIT_SECONDS:-180}" step="${WAIT_STEP_SECONDS:-5}" waited=0 count
  local user database
  user="$(coolify_env_value DB_USERNAME)"; database="$(coolify_env_value DB_DATABASE)"
  while :; do
    count="$(docker exec "$COOLIFY_DB_CONTAINER" psql -U "${user:-coolify}" -d "${database:-coolify}" -tAc \
      'select count(*) from users' 2>/dev/null | tr -d '[:space:]' || true)"
    [[ "$count" =~ ^[0-9]+$ ]] && [ "$count" -gt 0 ] && return 0
    [ "$waited" -lt "$seconds" ] || return 1
    sleep "$step"
    waited=$((waited + step))
  done
}

# No account means the sign-up page on :8000 is open to whoever comes first: the person must take it now
require_account() {
  say "Verific contul de administrator Coolify..."
  account_created && { say "Contul de administrator Coolify există."; forget_coolify_password; return 0; }
  open_firewall
  warn ""
  warn "ATENȚIE: Coolify nu are încă un cont de administrator, deci pagina lui de înscriere este deschisă oricui."
  warn "De obicei Coolify a refuzat contul pentru că parola apare în listele de parole furate de pe internet,"
  warn "sau pentru că domeniul adresei de e-mail nu există."
  warn "Deschideți ACUM în browser http://$(public_ip):8000 și creați contul pe pagina care apare, cu altă parolă."
  warn "Apoi rulați din nou: sudo bash $SELF"
  exit 1
}

# Coolify reads ROOT_USER_PASSWORD only to create the first account; once that exists the value is blanked (the key
# stays, empty, as in Coolify's own .env template). The file keeps its owner and mode.
forget_coolify_password() {
  local tmp
  [ -f "$COOLIFY_ENV_FILE" ] && grep -q '^ROOT_USER_PASSWORD=.' "$COOLIFY_ENV_FILE" || return 0
  if tmp="$(mktemp "$COOLIFY_ENV_FILE.XXXXXX")" && cp -p "$COOLIFY_ENV_FILE" "$tmp" &&
    awk '/^ROOT_USER_PASSWORD=/ { print "ROOT_USER_PASSWORD="; next } { print }' "$COOLIFY_ENV_FILE" > "$tmp" &&
    mv "$tmp" "$COOLIFY_ENV_FILE"; then
    say "Am șters parola contului Coolify din $COOLIFY_ENV_FILE: contul există, iar Coolify nu mai are nevoie de ea acolo."
  else
    rm -f "${tmp:-}"
    warn "Atenție: nu am putut șterge parola contului Coolify din $COOLIFY_ENV_FILE. Ștergeți de mână valoarea de după ROOT_USER_PASSWORD=."
  fi
}

install_coolify() {
  say "Instalez Coolify (și Docker). Durează câteva minute..."
  # The account travels only in the environment of the installer: never in an argument, never on the screen
  curl -fsSL "$COOLIFY_INSTALL_URL" |
    ROOT_USERNAME="$COOLIFY_NAME" ROOT_USER_EMAIL="$COOLIFY_EMAIL" ROOT_USER_PASSWORD="$COOLIFY_PASSWORD" bash ||
    die "Instalarea Coolify a eșuat. Verificați conexiunea la internet și rulați din nou comanda."
  unset COOLIFY_PASSWORD
}

registry_login() {
  command -v docker >/dev/null 2>&1 || die "Docker lipsește după instalarea Coolify. Rulați din nou comanda."
  local host="${REGISTRY%%/*}" errors
  errors="$(mktemp)"
  if ! printf '%s' "$REGISTRY_KEY" | docker login "$host" -u "${REGISTRY_USER:-church-client}" --password-stdin >/dev/null 2>"$errors"; then
    if grep -qiE 'unauthorized|denied|incorrect|invalid|401|403' "$errors"; then
      rm -f "$errors"
      die "Cheia de acces a fost refuzată. Verificați cheia primită și rulați din nou comanda (Coolify rămâne instalat)."
    fi
    rm -f "$errors"
    die "Nu pot contacta registrul de imagini $host. Verificați conexiunea la internet și rulați din nou comanda."
  fi
  rm -f "$errors"
  unset REGISTRY_KEY
  say "Serverul are acces la imaginile aplicației ($host)."
}

open_firewall() {
  local list="${FIREWALL_PORTS[*]}" port
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
    for port in "${FIREWALL_PORTS[@]}"; do
      ufw allow "$port/tcp" >/dev/null || die "Nu am putut deschide portul $port în firewall (ufw)."
    done
    say "Am deschis în firewall (ufw) porturile ${list// /, }: SSH (22), site-ul (80, 443) și Coolify (8000, 6001, 6002)."
  else
    say "Firewall-ul serverului (ufw) nu este pornit; nu am schimbat nimic. Dacă furnizorul serverului are un firewall în pagina lui, deschideți acolo porturile ${list// /, }."
  fi
}

valid_ipv4() {
  local ip="$1" part
  [[ "$ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  local IFS=.
  for part in $ip; do [ "$((10#$part))" -le 255 ] || return 1; done
}

# The public address of the server, or the placeholder when it cannot be found
public_ip() {
  local ip
  ip="$(curl -fsS --max-time 10 "${BOOTSTRAP_IP_LOOKUP_URL:-https://api.ipify.org}" 2>/dev/null | tr -d '[:space:]' || true)"
  if valid_ipv4 "$ip"; then printf '%s' "$ip"; else printf '<adresa-IP-a-serverului>'; fi
}

print_next_steps() {
  local ip="$1"
  cat <<EOF

Pașii următori, în ordine:
1. La firma unde ați cumpărat domeniul, adăugați două înregistrări DNS de tip A, ambele cu valoarea $ip:
   <domeniu> (de exemplu biserica.example.test) și coolify.<domeniu>. Așteptați câteva minute. Nu deschideți
   domeniul înainte: un calculator care l-a căutat prea devreme ține minte "nu există" până la o oră.
2. Deschideți în browser http://$ip:8000 și intrați cu contul Coolify creat acum (e-mailul și parola de mai sus).
   În Settings, la Instance's Domain, puneți adresa Coolify, de exemplu https://coolify.<domeniu>.
   Dacă pagina nu se deschide și furnizorul serverului are un firewall în pagina lui de administrare, deschideți
   acolo porturile ${FIREWALL_PORTS[*]}.
3. În Coolify: Projects, apoi New Resource, apoi Docker Compose. Lipiți fișierul afișat mai sus.
4. Coolify a pus deja adrese care se termină în sslip.io. În Manage Domains, la fiecare rând, alegeți Edit:
   Frontend: https, domeniul <domeniu>, portul lăsat așa, fără cale.
   Backend: https, același domeniu, portul lăsat așa, calea /api/v1.
5. În setările serviciului Backend, la Path prefixes, alegeți Keep prefixes.
6. Apăsați Deploy și așteptați să se termine.
7. Deschideți jurnalul (Logs) serviciului Backend și citiți codul de configurare. Apoi deschideți
   https://<domeniu>/setup și scrieți codul. Ați pierdut codul? Apăsați Restart: în jurnal apare unul nou.

Fișierul de lipit se poate afișa din nou oricând cu:
  bash $SELF --print-compose
EOF
}

main() {
  case "${1:-}" in
    --print-compose) exec bash "$DEPLOY_DIR/coolify-compose.sh" ;;
    '') ;;
    -h|--help) say "Utilizare: sudo bash $SELF  |  bash $SELF --print-compose"; exit 0 ;;
    *) die "Opțiune necunoscută: $1. Utilizare: sudo bash $SELF  |  bash $SELF --print-compose" ;;
  esac
  check_root
  check_os
  check_arch
  check_memory
  check_disk
  check_curl
  # Rendered before anything changes: a broken release folder stops here, with nothing installed
  local compose_text
  compose_text="$(bash "$DEPLOY_DIR/coolify-compose.sh")" || exit 1
  # Checked by coolify-compose.sh above; the registry host is the part before the first /
  REGISTRY="$(sed -n 's/^REGISTRY=//p' "${RELEASE_ENV_FILE:-$DEPLOY_DIR/release.env}" | tail -n 1)"
  open_terminal
  # The installer writes its .env before it starts Coolify: only a running Coolify counts as installed
  if coolify_running; then
    say "Coolify este deja instalat pe acest server; nu îl instalez din nou și nu creez alt cont."
  else
    [ ! -f "$COOLIFY_ENV_FILE" ] || say "O instalare Coolify anterioară nu s-a terminat; o reiau."
    ask_coolify_account
    install_coolify
  fi
  require_account
  ask_registry_key
  registry_login
  open_firewall
  say ""
  say "Fișierul de lipit în Coolify este între cele două linii -----:"
  say "-----"
  printf '%s\n' "$compose_text"
  say "-----"
  print_next_steps "$(public_ip)"
}

main "$@"
