#!/usr/bin/env bash
# Update to a new version, with automatic rollback: manage.sh update [version] [--allow-downgrade]
# Registry install: the version is the argument or APP_VERSION in release.env, the images are pulled. Source install
# (COMPOSE_FILE in .env names compose.source.yml): the version is source-<git commit>, the images are built, and the
# git tree must be clean. Order: lock, checks, images, maintenance (frontend and backend stopped, Caddy answers 503),
# copy of the data (no pruning), new APP_VERSION written atomically, start, wait for health. On failure the old
# APP_VERSION, the copy (restore_data) and the old images come back. Old images are never removed.
# Exit codes: 0 done, 1 failed and nothing changed, 2 failed and rolled back, 3 failed and the app is not running:
# either the rollback failed too (rerun it with manage.sh rollback), or the data were never touched and the old
# version would not start again (STATE=unchanged: nothing to roll back, start the app or run update again).
# .update-state (STATE=running|done|unchanged, FROM, TO, BACKUP) records what is going on. "running" left behind means
# an interrupted or failed run: update refuses until manage.sh rollback has been run. "done" is what rollback reads.
# "unchanged" makes rollback refuse, so it cannot restore the copy of an earlier update over data that never changed.
# rollback.sh sources this file; main runs only when the file is executed.
set -euo pipefail
DEPLOY_DIR="${DEPLOY_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
# shellcheck source=lib.sh
. "$DEPLOY_DIR/lib.sh"
# shellcheck source=restore.sh
. "$DEPLOY_DIR/restore.sh"

STATE_FILE="$DEPLOY_DIR/.update-state"
HEALTH_WAIT="${UPDATE_HEALTH_SECONDS:-180}"
MIN_DISK_KB="${UPDATE_MIN_DISK_KB:-3145728}"
VERSION_PATTERN='^[A-Za-z0-9][A-Za-z0-9._-]*$'
UPDATE_FROM=""; UPDATE_TO=""; UPDATE_BACKUP=""
PENDING_TMP=""
PREV_STATE_FILE="$STATE_FILE.prev"
DISK_HINT="Verificați spațiul liber pe disc cu: df -h (și eliberați spațiu dacă e plin)."

# --- the state file ------------------------------------------------------------------------------------

state_get() { [ -f "$STATE_FILE" ] || return 0; { sed -n "s/^$1=//p" "$STATE_FILE" || true; } | head -n 1; }
state_write() {
  local tmp
  tmp="$(umask 077 && mktemp "$DEPLOY_DIR/.update-state.XXXXXX")" || return 1
  PENDING_TMP="$tmp"
  printf 'STATE=%s\nFROM=%s\nTO=%s\nBACKUP=%s\n' "$1" "$UPDATE_FROM" "$UPDATE_TO" "$UPDATE_BACKUP" > "$tmp" && mv "$tmp" "$STATE_FILE" || { rm -f "$tmp"; PENDING_TMP=""; return 1; }
  PENDING_TMP=""
}
# An unfinished update that has no copy yet or failed leaves the earlier "done" record as it was (if there was one)
finish_state() {
  if [ -f "$PREV_STATE_FILE" ]; then mv -f "$PREV_STATE_FILE" "$STATE_FILE" 2>/dev/null || true; else rm -f "$STATE_FILE"; fi
}
backup_exists() {
  [ -z "$UPDATE_BACKUP" ] || backend_tool test -f "$CONTAINER_BACKUP_DIR/$UPDATE_BACKUP" </dev/null >/dev/null 2>&1
}
state_load() { UPDATE_FROM="$(state_get FROM)"; UPDATE_TO="$(state_get TO)"; UPDATE_BACKUP="$(state_get BACKUP)"; }

# --- shared pieces ---------------------------------------------------------------------------------------

# Writes APP_VERSION into .env atomically (a temp file in the same folder, then a rename); nothing else changes
set_app_version() {
  local tmp
  # Already there (an interrupted update never got to write it): nothing to write, and nothing that can fail on a full disk
  if grep -qx "APP_VERSION=$1" "$DEPLOY_DIR/.env" 2>/dev/null; then export APP_VERSION="$1"; return 0; fi
  tmp="$(umask 077 && mktemp "$DEPLOY_DIR/.env.XXXXXX")" || return 1
  PENDING_TMP="$tmp"
  NEW_VERSION="$1" awk '
    /^APP_VERSION=/ { if (!seen) print "APP_VERSION=" ENVIRON["NEW_VERSION"]; seen = 1; next }
    { print }
    END { if (!seen) print "APP_VERSION=" ENVIRON["NEW_VERSION"] }
  ' "$DEPLOY_DIR/.env" > "$tmp" && chmod 600 "$tmp" && mv "$tmp" "$DEPLOY_DIR/.env" || { rm -f "$tmp"; PENDING_TMP=""; return 1; }
  PENDING_TMP=""
  # load_env exported the old value, which would win over the file for Compose
  export APP_VERSION="$1"
}

start_app() {
  compose up -d --no-deps --force-recreate backend frontend >/dev/null && wait_healthy "$HEALTH_WAIT" backend && wait_healthy "$HEALTH_WAIT" frontend
}

# Back to FROM: its APP_VERSION, and the data from the copy when there is one. Returns 1 when any step fails.
revert_to_previous() {
  set_app_version "$UPDATE_FROM" || { warn "Nu am putut scrie versiunea $UPDATE_FROM în .env."; return 1; }
  if [ -n "$UPDATE_BACKUP" ]; then
    restore_data "$UPDATE_BACKUP" || return 1
  fi
  start_app || { warn "Aplicația nu a ajuns în stare bună pe versiunea $UPDATE_FROM."; return 1; }
}

# Exit 3: says what state the server is in and what to run. The state file stays, so manage.sh rollback can repeat it.
rollback_failed() {
  warn ""
  warn "REVENIREA A EȘUAT. Aplicația poate fi oprită sau într-o stare mixtă."
  if [ -n "$UPDATE_BACKUP" ]; then
    if backup_exists; then
      warn "Copia de siguranță făcută înainte de actualizare este păstrată pe server: $UPDATE_BACKUP (nu o ștergeți)."
    else
      warn "Copia de siguranță $UPDATE_BACKUP nu mai există pe server sau nu am putut verifica. Vedeți ce copii sunt: manage.sh backup list"
    fi
  fi
  if [ "$RESTORE_STAGE" = "swap" ]; then
    warn "Baza de date este deja cea din copie, dar fișierele încărcate nu: cele de dinainte sunt în folderul .restore-old din volumul uploads. Nu porniți aplicația înainte de a repeta revenirea."
  fi
  warn "Ce aveți de făcut:"
  warn "  1. Citiți mesajele de mai sus și rezolvați cauza. $DISK_HINT"
  warn "  2. Rulați: manage.sh rollback --yes   (repetă revenirea la versiunea $UPDATE_FROM cu copia de mai sus)"
  warn "  3. Dacă nici așa nu merge, contactați furnizorul și trimiteți-i mesajele de mai sus."
  exit 3
}

on_interrupt() {
  trap - INT TERM
  [ -z "$PENDING_TMP" ] || rm -f "$PENDING_TMP"
  warn ""
  warn "Actualizarea a fost întreruptă. Versiunea și datele pot să nu se potrivească."
  warn "Rulați: manage.sh rollback   (revine la versiunea ${UPDATE_FROM:-anterioară}${UPDATE_BACKUP:+ cu copia $UPDATE_BACKUP})."
  exit 130
}

# --- the checks --------------------------------------------------------------------------------------------

check_pending() {
  [ -f "$STATE_FILE" ] || return 0
  [ "$(state_get STATE)" = "running" ] || return 0
  die "O actualizare anterioară (de la $(state_get FROM) la $(state_get TO)) a fost întreruptă sau nu s-a încheiat. Rulați mai întâi: manage.sh rollback"
}

check_disk() {
  local kb="${UPDATE_DISK_KB:-}"
  [ -n "$kb" ] || kb="$(disk_free_kb)"
  [[ "$kb" =~ ^[0-9]+$ ]] || return 0
  [ "$kb" -ge "$MIN_DISK_KB" ] || die "Nu este destul spațiu pe disc pentru actualizare (sunt libere $((kb / 1024)) MB, trebuie cel puțin $((MIN_DISK_KB / 1024)) MB). Nu am schimbat nimic."
}

image_of() { printf '%s/church-app-%s:%s' "${REGISTRY:-local}" "$1" "$UPDATE_TO"; }

# The major version that made the database files (PG_VERSION in the data folder): from the running container, else
# from the volume through a throwaway container of the new image. Empty when it cannot be read.
data_pg_major() {
  local image="$1" out
  out="$(postgres_exec cat /var/lib/postgresql/data/PG_VERSION </dev/null 2>/dev/null || true)"
  # docker run would create a missing volume (without Compose's labels), so only an existing one is read
  if ! [[ "$out" =~ ^[0-9]+$ ]] && [ -n "$image" ] && docker volume inspect "${PROJECT_NAME}_postgres_data" >/dev/null 2>&1; then
    out="$(docker run --rm -v "${PROJECT_NAME}_postgres_data:/data:ro" --entrypoint cat "$image" /data/PG_VERSION </dev/null 2>/dev/null || true)"
  fi
  out="$(printf '%s' "$out" | tr -d '[:space:]')"
  [[ "$out" =~ ^[0-9]+$ ]] && printf '%s' "$out"
  return 0
}

# Postgres cannot open files made by another major version, so a new compose.yml with a different postgres major
# would leave the database down. Refused before anything stops; a check that cannot read either side lets the update go on.
check_postgres_major() {
  local image new_major data_major
  image="$({ sed -n 's/^[[:space:]]*image:[[:space:]]*\(postgres:[^[:space:]]*\).*/\1/p' "$DEPLOY_DIR/compose.yml" 2>/dev/null || true; } | head -n 1)"
  new_major="$(printf '%s' "$image" | sed -n 's/^postgres:\([0-9][0-9]*\).*/\1/p')"
  [ -n "$new_major" ] || return 0
  data_major="$(data_pg_major "$image")"
  [ -n "$data_major" ] && [ "$data_major" != "$new_major" ] || return 0
  warn "Versiunea nouă folosește PostgreSQL $new_major, iar baza de date de acum a fost făcută cu PostgreSQL $data_major. Actualizarea nu poate muta singură datele de la o versiune la alta."
  warn "Nu am schimbat nimic; aplicația rulează mai departe pe versiunea $UPDATE_FROM. Nu rulați docker compose up -d cu fișierele noi din acest folder: ar porni baza de date pe PostgreSQL $new_major și aplicația s-ar opri."
  warn "Cum treceți la versiunea nouă: faceți o copie (manage.sh backup) și copiați-o de pe server, faceți o instalare nouă a versiunii noi, apoi restaurați copia acolo. Pașii sunt în ghidul docs/guide/backup-restore.md#restoring-on-a-new-server."
  exit 1
}

# A version given by hand that is not the one of release.env: the Compose files of this folder come from the release
# tag that brought release.env, so they may not fit the target version. Only a warning; the update goes on. After an
# exit 0 a second update does nothing (same version), so the warning names how the new Compose files are applied.
warn_release_mismatch() {
  local requested="$1" release_version
  [ -n "$requested" ] && [ -f "$DEPLOY_DIR/release.env" ] || return 0
  release_version="$({ sed -n 's/^APP_VERSION=//p' "$DEPLOY_DIR/release.env" || true; } | head -n 1)"
  case "$release_version" in ""|*"<"*) return 0 ;; esac
  [ "$release_version" != "$requested" ] || return 0
  # The release checkout is the parent of deploy/; the tag is fetched there
  local code_dir
  code_dir="$(cd "$DEPLOY_DIR/.." && pwd)"
  warn "Atenție: release.env din $DEPLOY_DIR este al versiunii $release_version, nu al versiunii cerute $requested: fișierele Compose din acest folder nu sunt ale versiunii $requested."
  warn "Pentru o actualizare sigură descărcați întâi eticheta versiunii $requested (release tag) de la furnizor în $code_dir, apoi rulați: manage.sh update"
  warn "Dacă această actualizare se termină cu ieșire 0, după ce descărcați eticheta nu mai rulați manage.sh update (versiunea este deja instalată), ci aplicați fișierele Compose noi cu: docker compose -p $PROJECT_NAME up -d (în $DEPLOY_DIR)"
}

# Sets UPDATE_TO; SOURCE_MODE says which kind of install this is
resolve_target() {
  local requested="$1" release_version=""
  SOURCE_MODE=0
  case "${COMPOSE_FILE:-}" in *compose.source.yml*) SOURCE_MODE=1 ;; esac
  if [ "$SOURCE_MODE" -eq 1 ]; then
    command -v git >/dev/null 2>&1 || die "Lipsește comanda git, necesară pentru actualizarea din cod sursă."
    git -C "$DEPLOY_DIR" rev-parse --git-dir >/dev/null 2>&1 || die "Folderul $DEPLOY_DIR nu este un depozit git; nu pot actualiza din cod sursă."
    # Only tracked files count: .env, .lock and the like are untracked on purpose
    if [ -n "$(git -C "$DEPLOY_DIR" status --porcelain --untracked-files=no 2>/dev/null)" ]; then
      die "Codul sursă are modificări nesalvate (git status). Salvați-le sau anulați-le, apoi repetați actualizarea. Nu am schimbat nimic."
    fi
    UPDATE_TO="${requested:-source-$(git -C "$DEPLOY_DIR" rev-parse --short HEAD)}"
  else
    if [ -z "${REGISTRY:-}" ] && [ -f "$DEPLOY_DIR/release.env" ]; then
      REGISTRY="$({ sed -n 's/^REGISTRY=//p' "$DEPLOY_DIR/release.env" || true; } | head -n 1)"; export REGISTRY
    fi
    [ -z "$requested" ] && [ -f "$DEPLOY_DIR/release.env" ] && release_version="$({ sed -n 's/^APP_VERSION=//p' "$DEPLOY_DIR/release.env" || true; } | head -n 1)"
    # Angle brackets mark the placeholder of a source checkout, not a release
    case "${release_version:-}" in *"<"*) release_version="" ;; esac
    case "${REGISTRY:-}" in *"<"*) REGISTRY=""; export REGISTRY ;; esac
    UPDATE_TO="${requested:-$release_version}"
    warn_release_mismatch "$requested"
    [ -n "$UPDATE_TO" ] || die "Nu știu la ce versiune să actualizez. Dați versiunea (manage.sh update 1.3.0) sau puneți fișierul release.env dintr-o etichetă de versiune (release tag) primită de la furnizor în $DEPLOY_DIR."
    [ -n "${REGISTRY:-}" ] || die "Lipsește adresa registry-ului (REGISTRY în .env sau release.env dintr-o etichetă de versiune, release tag, primită de la furnizor)."
  fi
  [[ "$UPDATE_TO" =~ $VERSION_PATTERN ]] || die "Versiune nepermisă: $UPDATE_TO"
}

get_images() {
  local service
  if [ "$SOURCE_MODE" -eq 1 ]; then
    say "Construiesc imaginile versiunii $UPDATE_TO din cod (durează câteva minute)..."
    prepare_source_geodata || die "Pregătirea indexului offline de adrese a eșuat. Aplicația rulează mai departe pe versiunea $UPDATE_FROM."
    local log
    for service in backend frontend; do
      log="$(mktemp)"
      build_source_image "$service" "$(image_of "$service")" >"$log" 2>&1 || { tail -n 15 "$log" >&2; rm -f "$log"; die "Construirea imaginii $service a eșuat. Aplicația rulează mai departe pe versiunea $UPDATE_FROM; nu am schimbat nimic."; }
      rm -f "$log"
    done
    return 0
  fi
  if [ -n "${REGISTRY_KEY:-}" ]; then
    printf '%s' "$REGISTRY_KEY" | docker login "${REGISTRY%%/*}" -u "${REGISTRY_USER:-church-client}" --password-stdin >/dev/null 2>&1 || die "Autentificarea la ${REGISTRY%%/*} a eșuat. Aplicația rulează mai departe pe versiunea $UPDATE_FROM; nu am schimbat nimic."
  fi
  say "Descarc imaginile versiunii $UPDATE_TO..."
  for service in backend frontend; do
    docker pull -q "$(image_of $service)" >/dev/null || die "Nu pot descărca imaginea $service a versiunii $UPDATE_TO (conexiune sau cheie de acces). Aplicația rulează mai departe pe versiunea $UPDATE_FROM; nu am schimbat nimic."
  done
}

# Failure before any change to the data: the same version is started again and checked (backend and frontend). Exit 1 when
# it runs, exit 3 when it does not (the message then says so, and the data are still the old ones).
abort_unchanged() {
  warn "$1"
  if compose up -d --no-deps backend frontend >/dev/null 2>&1 && wait_healthy "$HEALTH_WAIT" backend && wait_healthy "$HEALTH_WAIT" frontend; then
    warn "Aplicația rulează din nou pe versiunea $UPDATE_FROM. Nu s-a schimbat nimic."
    finish_state
    exit 1
  fi
  record_unchanged
  warn "Aplicația nu a putut fi pornită din nou pe versiunea $UPDATE_FROM sau nu a ajuns în stare bună. Datele și versiunea nu au fost schimbate."
  warn "Ce aveți de făcut:"
  warn "  1. Rezolvați cauza din mesajele de mai sus. $DISK_HINT"
  warn "  2. Porniți aplicația cu: docker compose -p $PROJECT_NAME up -d (în $DEPLOY_DIR) sau repetați actualizarea: manage.sh update"
  warn "  3. Nu rulați manage.sh rollback: nu este nimic de anulat, iar comanda refuză în acest caz."
  warn "Detalii: docker compose -p $PROJECT_NAME ps și docker compose -p $PROJECT_NAME logs backend (în $DEPLOY_DIR)."
  exit 3
}

# The data were never touched: "unchanged" (FROM is the version installed now, no copy) replaces the earlier "done"
# record, so rollback refuses instead of restoring the copy of an earlier update. When even that cannot be written
# (a full disk), no record at all also makes rollback refuse.
record_unchanged() {
  rm -f "$PREV_STATE_FILE"
  UPDATE_BACKUP=""
  state_write unchanged || rm -f "$STATE_FILE"
}

# After the copy, before the new version starts: a rollback needs room for the archive twice over and its contents
# (the work folder inside the install folder, the backups volume's filesystem). Returns 1 with a message when there is not enough.
check_restore_space() {
  local out size avail_kb work_kb="${UPDATE_WORK_DISK_KB:-${UPDATE_DISK_KB:-}}" need_kb
  out="$(backend_tool sh -c '# space
set -e
size="$(wc -c < "/app/backups/install/$1")"
avail="$(df -Pk /app/backups | awk "NR==2 { print \$4 }")"
echo "$size $avail"' sh "$UPDATE_BACKUP" </dev/null 2>/dev/null | tail -n 1)" || return 0
  size="${out%% *}"; avail_kb="${out##* }"
  [[ "$size" =~ ^[0-9]+$ ]] && [[ "$avail_kb" =~ ^[0-9]+$ ]] || return 0
  # The work folder may not exist yet; it is created inside the install folder, so that folder's disk is measured
  [ -n "$work_kb" ] || work_kb="$(df -Pk "$DEPLOY_DIR" 2>/dev/null | awk 'NR==2 { print $4 }' || true)"
  [[ "$work_kb" =~ ^[0-9]+$ ]] || return 0
  need_kb=$((size * 3 / 1024 + 1))
  if [ "$avail_kb" -lt "$need_kb" ] || [ "$work_kb" -lt "$need_kb" ]; then
    warn "Nu este destul spațiu liber ca o eventuală revenire să poată folosi copia (trebuie cca $((need_kb / 1024)) MB liberi, sunt $((avail_kb / 1024)) MB în volumul de copii și $((work_kb / 1024)) MB pentru folderul de lucru $WORK_ROOT). $DISK_HINT"
    return 1
  fi
}

usage() { die "Folosire: manage.sh update [versiune] [--allow-downgrade]"; }

update_main() {
  local requested="" allow_downgrade=0
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --allow-downgrade) allow_downgrade=1 ;;
      -*) usage ;;
      *) [ -z "$requested" ] || usage; requested="$1" ;;
    esac
    shift
  done
  command -v docker >/dev/null 2>&1 || die "Docker nu este instalat sau nu este în PATH."
  acquire_lock
  load_env
  check_pending
  UPDATE_FROM="${APP_VERSION:-}"
  [ -n "$UPDATE_FROM" ] || die "Lipsește APP_VERSION din .env."
  resolve_target "$requested"
  if [ "$UPDATE_TO" = "$UPDATE_FROM" ]; then say "Versiunea $UPDATE_FROM este deja instalată. Nu e nimic de făcut."; exit 0; fi
  if version_newer "$UPDATE_FROM" "$UPDATE_TO" && [ "$allow_downgrade" -eq 0 ]; then
    die "Versiunea $UPDATE_TO este mai veche decât cea instalată ($UPDATE_FROM). Datele noi pot să nu funcționeze cu ea. Dacă ați înțeles riscul, repetați cu --allow-downgrade. Nu am schimbat nimic."
  fi
  check_disk
  check_postgres_major
  get_images

  # From here the app is in maintenance. A kill leaves the state file, which the next run reports.
  say "Încep actualizarea de la $UPDATE_FROM la $UPDATE_TO. Aplicația este oprită cât timp durează."
  UPDATE_BACKUP=""
  # The record of the last finished update stays until this one succeeds (a failed one gives it back)
  rm -f "$PREV_STATE_FILE"
  if [ "$(state_get STATE)" = "done" ]; then cp -p "$STATE_FILE" "$PREV_STATE_FILE" 2>/dev/null || true; fi
  state_write running || { finish_state; die "Nu pot scrie $STATE_FILE. Nu am schimbat nimic. $DISK_HINT"; }
  trap on_interrupt INT TERM
  compose stop frontend backend >/dev/null || abort_unchanged "Aplicația nu a putut fi oprită."
  compose up -d postgres >/dev/null && wait_postgres || abort_unchanged "Baza de date nu a pornit."
  local name
  name="$(backend_tool node dist/scripts/backup-run.js --pre-update </dev/null | tail -n 1)" || name=""
  [[ "$name" =~ $ARCHIVE_PATTERN ]] || abort_unchanged "Copia de siguranță dinainte de actualizare a eșuat. $DISK_HINT"
  UPDATE_BACKUP="$name"
  state_write running || abort_unchanged "Nu pot scrie $STATE_FILE. $DISK_HINT"
  say "Datele de acum au fost salvate în copia $UPDATE_BACKUP (rămâne pe server)."
  check_restore_space || abort_unchanged "Actualizarea s-a oprit înainte de a porni versiunea nouă."
  set_app_version "$UPDATE_TO" || abort_unchanged "Nu am putut scrie versiunea nouă în .env. $DISK_HINT"

  if start_app; then
    state_write done || warn "Atenție: nu am putut scrie $STATE_FILE; comanda manage.sh rollback nu va ști la ce să revină."
    trap - INT TERM
    # The earlier copy is no longer needed once this update works; a rollback to before it is then not possible any more
    backend_tool node dist/scripts/backup-run.js --drop-old-pre-update "$UPDATE_BACKUP" </dev/null >/dev/null 2>&1 || warn "Atenție: copiile mai vechi de dinaintea actualizărilor nu au putut fi șterse."
    say "Actualizarea la versiunea $UPDATE_TO s-a terminat. Aplicația rulează."
    say "Dacă ceva nu merge, reveniți cu: manage.sh rollback (datele de după actualizare se pierd). Versiunea anterioară: $UPDATE_FROM."
    if [ -f "$PREV_STATE_FILE" ]; then
      say "Revenirea la versiunea de dinaintea actualizării precedente ($(sed -n 's/^FROM=//p' "$PREV_STATE_FILE" | head -n 1)) nu mai este posibilă."
      rm -f "$PREV_STATE_FILE"
    fi
    exit 0
  fi
  warn "Versiunea $UPDATE_TO nu a pornit corect. Revin la $UPDATE_FROM cu datele din copie."
  if revert_to_previous; then
    trap - INT TERM
    finish_state
    warn "Am revenit la versiunea $UPDATE_FROM; datele sunt cele de dinainte de actualizare. Copia $UPDATE_BACKUP rămâne pe server."
    exit 2
  fi
  trap - INT TERM
  rollback_failed
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then update_main "$@"; fi
