#!/usr/bin/env bash
# Restore from a backup archive: manage.sh restore <file or archive name> [--yes]
# <file> is a path on this server, or the name of an archive in the `backups` volume (see: manage.sh backup list).
# The archive (database.dump, manifest.json, secrets.env, uploads) comes from manage.sh backup.
# Other scripts can source this file and call restore_data <file or archive name> (database and uploads only; it
# stops backend and frontend, the caller starts them again; it returns 1 on failure and removes its work files).
# main runs only when the file is executed.
set -euo pipefail
DEPLOY_DIR="${DEPLOY_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
# shellcheck source=lib.sh
. "$DEPLOY_DIR/lib.sh"

CONTAINER_BACKUP_DIR="/app/backups/install"
# The work folder (archive copy, extracted files, secrets in plain text): on disk inside the install folder, never the
# host /tmp, which can be a small tmpfs. Git-ignored, mode 700, removed after use.
WORK_ROOT="$DEPLOY_DIR/.work"
ARCHIVE_PATTERN='^chapp-(backup|preupdate)-[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9]+\.tar\.gz$'
CONFIRM_WORD="RESTAURARE"
# Settings the archive may replace in .env (the names backupSecrets.ts writes). DB_* is never replaced.
SECRET_NAMES=" EMAIL_SETTINGS_ENCRYPTION_KEY PUBLIC_CERTIFICATE_VERIFICATION_SECRET SMTP_USER SMTP_PASSWORD SMSO_API_KEY TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN REDIS_URL "
WORK_DIR=""
EXTRACT_DIR=""
EXTRACT_FOR=""
ARCHIVE_FILE=""
SAFETY_COPY=1
SECRETS_PLAN=""
SAFETY_ARCHIVE=""
# How far restore_data / restore_prepared got when it failed. Callers rely on these values:
#   ""        nothing was changed (including a missing .env); backend and frontend may be stopped
#   staging   the uploads were being staged; old database and files untouched
#   database  the database restore failed in its transaction; old database and files untouched
#   swap      the database is the restored one and the files are being swapped: a mixed state, do not start the app
# After success it is "".
RESTORE_STAGE=""
OLD_TRAP_TERM=""
OLD_TRAP_INT=""

postgres_exec() { compose exec -T postgres "$@"; }
cleanup() { [ -z "$WORK_DIR" ] || rm -rf "$WORK_DIR"; rmdir "$WORK_ROOT" 2>/dev/null || true; }
# Every caller holds the operation lock, so anything already in the work folder was left by a killed run: it goes first
make_work_dir() {
  [ -z "$WORK_DIR" ] || return 0
  rm -rf "$WORK_ROOT"/restore.* 2>/dev/null || true
  if ! { (umask 077 && mkdir -p "$WORK_ROOT") && chmod 700 "$WORK_ROOT" && WORK_DIR="$(umask 077 && mktemp -d "$WORK_ROOT/restore.XXXXXX")"; }; then
    WORK_DIR=""
    warn "Nu pot crea folderul de lucru $WORK_ROOT. Verificați spațiul liber (df -h) și drepturile de scriere în $DEPLOY_DIR."
    return 1
  fi
}

# A kill (TERM, INT) removes the work folder, which holds the secrets in plain text. The caller's own traps are put back
# first and the signal is sent again, so they still run. Used by restore_data; main has its own simple trap.
on_kill() {
  local signal="$1"
  cleanup
  restore_signal_traps
  kill -s "$signal" "$$"
}
install_signal_traps() {
  OLD_TRAP_TERM="$(trap -p TERM)"; OLD_TRAP_INT="$(trap -p INT)"
  trap 'on_kill TERM' TERM
  trap 'on_kill INT' INT
}
restore_signal_traps() {
  if [ -n "$OLD_TRAP_TERM" ]; then eval "$OLD_TRAP_TERM"; else trap - TERM; fi
  if [ -n "$OLD_TRAP_INT" ]; then eval "$OLD_TRAP_INT"; else trap - INT; fi
}

# --- the archive ---------------------------------------------------------------------------------

# Finds the archive: a file on this server, or a name in the backups volume (copied out with a private umask).
# Returns 1 with a message when it cannot.
fetch_archive() {
  local arg="$1"
  make_work_dir || return 1
  if [ -f "$arg" ]; then
    [ -r "$arg" ] || { warn "Fișierul $arg nu poate fi citit. Copiile aparțin utilizatorului aplicației; încercați cu sudo."; return 1; }
    ARCHIVE_FILE="$arg"
  elif [ -d "$arg" ]; then
    warn "$arg este un folder, nu o copie de siguranță."; return 1
  elif [[ "$arg" =~ $ARCHIVE_PATTERN ]]; then
    (umask 077 && backend_tool cat "$CONTAINER_BACKUP_DIR/$arg" > "$WORK_DIR/archive.tar.gz" < /dev/null) 2>/dev/null || { warn "Copia $arg nu a fost găsită pe acest server. Vedeți lista cu: manage.sh backup list"; return 1; }
    ARCHIVE_FILE="$WORK_DIR/archive.tar.gz"
  else
    warn "Fișierul $arg nu există."; return 1
  fi
}

# Reads the whole archive (so a damaged one shows up now) and checks that it holds what a restore needs
check_archive() {
  local file="$1" list
  make_work_dir || return 1
  list="$WORK_DIR/list.txt"
  tar -tzf "$file" > "$list" 2>/dev/null || return 1
  grep -Eq '^(\./)?database\.dump$' "$list" || return 1
  # Nothing may be written outside the extraction folder
  if grep -Eq '(^|/)\.\.(/|$)|^/' "$list"; then return 1; fi
  # The folders restore.sh uses on the uploads volume while it works must not come back from an archive
  if grep -Eq '(^|/)\.restore-(staging|old[^/]*)(/|$)' "$list"; then return 1; fi
  # Only plain files and folders: no links of any kind, devices or pipes, anywhere in the archive
  tar -tvzf "$file" > "$WORK_DIR/types.txt" 2>/dev/null || return 1
  awk 'substr($0, 1, 1) !~ /^[-d]$/ { bad = 1 } END { exit bad }' "$WORK_DIR/types.txt" || return 1
  return 0
}

prepare_archive() {
  local file="$1"
  # Extracted once per archive: a different file starts over
  if [ -n "$EXTRACT_DIR" ] && [ "$EXTRACT_FOR" = "$file" ]; then return 0; fi
  [ -z "$EXTRACT_DIR" ] || rm -rf "$EXTRACT_DIR"
  EXTRACT_DIR=""; EXTRACT_FOR=""
  make_work_dir || return 1
  check_archive "$file" || { warn "Fișierul $file nu este o copie de siguranță validă sau este deteriorat."; return 1; }
  local target="$WORK_DIR/extracted"
  rm -rf "$target"
  mkdir -p "$target"
  tar -xzf "$file" -C "$target" --no-same-owner || { warn "Fișierul $file nu a putut fi dezarhivat."; return 1; }
  EXTRACT_DIR="$target"; EXTRACT_FOR="$file"
  # Links in place of the archive's own files would let it read or write elsewhere
  local name
  for name in database.dump manifest.json secrets.env uploads; do
    if [ -L "$EXTRACT_DIR/$name" ]; then warn "Copia conține un fișier nepermis ($name)."; return 1; fi
  done
  # uploads must be a folder: a plain file of that name would make the staging step fail after the stop
  if [ -e "$EXTRACT_DIR/uploads" ] && [ ! -d "$EXTRACT_DIR/uploads" ]; then warn "Fișierul $file nu este o copie de siguranță validă: uploads nu este un folder."; return 1; fi
  [ -f "$EXTRACT_DIR/database.dump" ] || { warn "Copia nu conține baza de date."; return 1; }
}

manifest_field() {
  [ -f "$EXTRACT_DIR/manifest.json" ] || return 0
  { grep -o "\"$1\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" "$EXTRACT_DIR/manifest.json" || true; } | head -n 1 | sed 's/.*:[[:space:]]*"\(.*\)"/\1/'
}

# 1 when the first version is newer than the second; only plain MAJOR.MINOR.PATCH (a leading v and a suffix are ignored)
version_newer() {
  local re='^v?([0-9]+)\.([0-9]+)\.([0-9]+)'
  [[ "$1" =~ $re ]] || return 1
  local a=("${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}")
  [[ "$2" =~ $re ]] || return 1
  local b=("${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}") i
  for i in 0 1 2; do
    [ "$((10#${a[$i]}))" -gt "$((10#${b[$i]}))" ] && return 0
    [ "$((10#${a[$i]}))" -lt "$((10#${b[$i]}))" ] && return 1
  done
  return 1
}

check_version() {
  local archive_version installed="${APP_VERSION:-}"
  archive_version="$(manifest_field appVersion)"
  if [ -z "$archive_version" ] || [ -z "$installed" ]; then
    warn "Atenție: versiunea copiei sau a instalării nu este cunoscută; nu o pot verifica."
    return 0
  fi
  if version_newer "$archive_version" "$installed"; then
    die "Copia a fost făcută cu versiunea $archive_version, iar pe acest server este instalată versiunea $installed. Instalați mai întâi versiunea $archive_version sau una mai nouă, apoi repetați restaurarea. Nu am schimbat nimic."
  fi
  if version_newer "$installed" "$archive_version"; then
    say "Copia este de la versiunea $archive_version; versiunea instalată este $installed. La pornire, migrările bazei de date vor rula."
  fi
}

# shellcheck source=restore-secrets.sh
. "$DEPLOY_DIR/restore-secrets.sh"

# --- data ------------------------------------------------------------------------------------------

wait_postgres() {
  local waited=0
  while [ "$waited" -lt "${1:-90}" ]; do
    postgres_exec pg_isready -q -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1 && return 0
    sleep "${WAIT_STEP_SECONDS:-3}"
    waited=$((waited + ${WAIT_STEP_SECONDS:-3}))
  done
  return 1
}

# The database is replaced in one transaction: the public schema is dropped and rebuilt from the dump, so tables
# that a newer version added are gone too and its migrations can run again. A failure leaves the old data in place.
SQL_RESTORE='set -e
export PGOPTIONS="-c client_min_messages=warning"
t="$(mktemp)"
trap "rm -f \"$t\"" EXIT
printf "%s\n" "DROP SCHEMA IF EXISTS public CASCADE;" "CREATE SCHEMA public AUTHORIZATION pg_database_owner;" "GRANT USAGE ON SCHEMA public TO PUBLIC;" > "$t"
pg_restore --clean --if-exists --no-owner -f - >> "$t"
psql -U "$1" -d "$2" -q -v ON_ERROR_STOP=1 --single-transaction -f "$t" > /dev/null'

restore_database() {
  postgres_exec sh -c "$SQL_RESTORE" sh "$DB_USER" "$DB_NAME" < "$EXTRACT_DIR/database.dump"
}

# Step 1 for the uploads, before the database is touched: the archive's files go to a staging folder on the
# uploads volume itself (same filesystem, so the swap later is a set of renames). The old files stay in place.
stage_uploads() {
  mkdir -p "$EXTRACT_DIR/uploads"
  # COPYFILE_DISABLE: bsdtar on macOS would add ._ metadata files; Linux ignores it
  COPYFILE_DISABLE=1 tar -C "$EXTRACT_DIR/uploads" -cf - . | backend_tool sh -c '# stage
set -e
rm -rf /app/uploads/.restore-staging
# Never delete earlier old files (they may be the only copy): keep them under a time-stamped name
if [ -e /app/uploads/.restore-old ]; then mv -- /app/uploads/.restore-old "/app/uploads/.restore-old.$(date +%s)"; fi
mkdir /app/uploads/.restore-staging
tar -xf - -C /app/uploads/.restore-staging'
}

# Step 2, after the database is committed: the old top-level entries are renamed away, the staged ones renamed in
swap_uploads() {
  backend_tool sh -c '# swap
set -e
cd /app/uploads
mkdir .restore-old
for e in * .[!.]* ..?*; do
  [ -e "$e" ] || [ -L "$e" ] || continue
  case "$e" in .restore-staging|.restore-old*) continue ;; esac
  mv -- "$e" .restore-old/
done
for e in .restore-staging/* .restore-staging/.[!.]* .restore-staging/..?*; do
  [ -e "$e" ] || [ -L "$e" ] || continue
  mv -- "$e" ./
done
rm -rf .restore-old .restore-staging' </dev/null
}

unstage_uploads() { backend_tool sh -c '# unstage
rm -rf /app/uploads/.restore-staging' </dev/null >/dev/null 2>&1 || true; }

# The steps on an extracted archive. Stops backend and frontend; the caller starts them again.
restore_prepared() {
  RESTORE_STAGE=""
  [ -f "$DEPLOY_DIR/.env" ] || { warn "Lipsește fișierul .env din $DEPLOY_DIR."; return 1; }
  [ -n "${DB_USER:-}" ] || load_env
  compose up -d postgres >/dev/null || return 1
  wait_postgres || { warn "Baza de date nu a pornit."; return 1; }
  compose stop backend frontend >/dev/null || { warn "Aplicația nu a putut fi oprită."; return 1; }
  RESTORE_STAGE=staging
  stage_uploads || { warn "Pregătirea fișierelor încărcate a eșuat."; return 1; }
  RESTORE_STAGE=database
  restore_database || { warn "Restaurarea bazei de date a eșuat."; return 1; }
  RESTORE_STAGE=swap
  swap_uploads || { warn "Înlocuirea fișierelor încărcate a eșuat."; return 1; }
  RESTORE_STAGE=""
}

# For other scripts: database and uploads from an archive (a file or a name in the backups volume). Leaves the work
# files (they hold the secrets in plain text) removed on every path; returns 1 with a message on failure.
restore_data() {
  local rc=0
  WORK_DIR=""; EXTRACT_DIR=""; EXTRACT_FOR=""; RESTORE_STAGE=""
  install_signal_traps
  { fetch_archive "$1" && prepare_archive "$ARCHIVE_FILE" && restore_prepared; } || rc=1
  [ "$RESTORE_STAGE" = "swap" ] || [ "$rc" = 0 ] || unstage_uploads
  cleanup
  WORK_DIR=""; EXTRACT_DIR=""; EXTRACT_FOR=""
  restore_signal_traps
  return "$rc"
}

# --- the command -------------------------------------------------------------------------------------

confirm() {
  [ "$ASSUME_YES" = 1 ] && return 0
  local answer=""
  warn "Restaurarea ÎNLOCUIEȘTE toate datele de acum (baza de date și fișierele încărcate) cu cele din copie."
  warn "Scrieți $CONFIRM_WORD pentru a continua:"
  read -r answer || true
  [ "$answer" = "$CONFIRM_WORD" ] || die "Restaurarea a fost anulată. Nu am schimbat nimic."
}

take_safety_copy() {
  if [ "$SAFETY_COPY" = 0 ]; then
    warn "Atenție: fără copie de siguranță a datelor de acum (--no-safety-copy)."
    return 0
  fi
  local name errors="$WORK_DIR/safety-copy.err" free_kb need_kb size
  # Without pruning: the retention of the normal backup must not delete the archive that is about to be restored
  name="$(backend_tool node dist/scripts/backup-run.js --no-prune </dev/null 2>"$errors" | tail -n 1)" || name=""
  [ ! -s "$errors" ] || cat "$errors" >&2
  if ! [[ "$name" =~ $ARCHIVE_PATTERN ]]; then
    # Causes that go away on their own or that the person can fix: no advice to drop the safety net
    if grep -q "deja în curs" "$errors" 2>/dev/null; then
      die "Nu am putut face copia de siguranță a datelor de acum, pentru că o altă copie rulează chiar acum (din asistent sau din aplicație). Nu am schimbat nimic. Așteptați câteva minute și repetați restaurarea."
    fi
    free_kb="${RESTORE_DISK_KB:-$(disk_free_kb)}"
    size="$(wc -c < "$ARCHIVE_FILE" 2>/dev/null | tr -d ' ' || true)"
    [[ "$size" =~ ^[0-9]+$ ]] || size=0
    need_kb=$((size * 2 / 1024 + 1048576))
    if [[ "$free_kb" =~ ^[0-9]+$ ]] && [ "$free_kb" -lt "$need_kb" ]; then
      die "Nu am putut face copia de siguranță a datelor de acum: spațiul liber pe disc este prea mic (sunt $((free_kb / 1024)) MB, trebuie cel puțin $((need_kb / 1024)) MB). Nu am schimbat nimic. Eliberați spațiu (verificați cu: df -h) și repetați restaurarea."
    fi
    die "Nu am putut face copia de siguranță a datelor de acum (vezi mesajul de mai sus). Nu am schimbat nimic. Repetați întâi restaurarea; dacă eșuează din nou din același motiv (de exemplu baza de date de acum este deteriorată și nu poate fi copiată) și acceptați să înlocuiți datele fără această copie, repetați comanda cu --no-safety-copy."
  fi
  SAFETY_ARCHIVE="$name"
  say "Datele de acum au fost salvate în copia $SAFETY_ARCHIVE (rămâne pe server)."
}

report_domain() {
  local domain
  domain="$(postgres_exec psql -U "$DB_USER" -d "$DB_NAME" -tA -c "SELECT setting_value FROM church_settings WHERE setting_key = 'public_domain'" 2>/dev/null | head -n 1 | tr -d '[:space:]' || true)"
  if [ -n "$domain" ]; then
    say "Domeniul din copie este $domain. Restaurarea nu schimbă configurarea serverului web (Caddy), care păstrează domeniul de acum. Dacă acest server trebuie să răspundă la $domain, setați-l din nou cu: manage.sh domain set $domain; altfel nu aveți nimic de făcut."
  fi
}

# Once the data are the archive's, a rollback of an unfinished update would put its pre-update copy over them. Its
# record is renamed (rollback refuses without it, update and start no longer wait for it) and kept for the supplier.
set_update_record_aside() {
  local state="$DEPLOY_DIR/.update-state"
  [ "$(sed -n 's/^STATE=//p' "$state" 2>/dev/null | head -n 1)" = "running" ] || return 0
  if mv -f "$state" "$state.after-restore" 2>/dev/null; then
    say "Actualizarea neterminată a fost lăsată deoparte: .update-state a fost redenumit .update-state.after-restore. Comanda manage.sh rollback nu mai este oferită, pentru că ar pune peste datele restaurate copia de dinainte de actualizare. Verificați doar versiunea din .env: sudo grep '^APP_VERSION=' $DEPLOY_DIR/.env"
  else
    warn "Atenție: nu am putut redenumi $state. Redenumiți-l voi: sudo mv $state $state.after-restore. Nu rulați manage.sh rollback: ar pune peste datele restaurate copia de dinainte de actualizare."
  fi
}

main() {
  ASSUME_YES=0
  local target=""
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --yes) ASSUME_YES=1 ;;
      --no-safety-copy) SAFETY_COPY=0 ;;
      -*) die "Opțiune necunoscută: $1. Folosire: manage.sh restore <fișier sau nume copie> [--yes] [--no-safety-copy]" ;;
      *) [ -z "$target" ] || die "Folosire: manage.sh restore <fișier sau nume copie> [--yes] [--no-safety-copy]"; target="$1" ;;
    esac
    shift
  done
  [ -n "$target" ] || die "Folosire: manage.sh restore <fișier sau nume copie> [--yes] [--no-safety-copy]"
  command -v docker >/dev/null 2>&1 || die "Docker nu este instalat sau nu este în PATH."
  trap cleanup EXIT
  if [ "$(sed -n 's/^STATE=//p' "$DEPLOY_DIR/.update-state" 2>/dev/null | head -n 1)" = "running" ]; then
    warn "Atenție: o actualizare nu s-a terminat (vezi $DEPLOY_DIR/.update-state). Dacă vreți să reveniți la versiunea dinainte de ea, rulați manage.sh rollback în loc de restore; o restaurare nu schimbă versiunea aplicației. Dacă restaurarea reușește, .update-state este redenumit .update-state.after-restore și manage.sh rollback nu mai este oferit."
  fi
  trap 'cleanup; exit 143' TERM
  trap 'cleanup; exit 130' INT
  acquire_lock
  load_env
  fetch_archive "$target" || exit 1
  prepare_archive "$ARCHIVE_FILE" || die "Nu am schimbat nimic."
  check_version
  plan_secrets
  say "Copia: $(manifest_field createdAt) (versiunea $(manifest_field appVersion))"
  confirm

  compose up -d postgres >/dev/null || die "Baza de date nu a pornit. Nu am schimbat nimic."
  wait_postgres || die "Baza de date nu a pornit. Nu am schimbat nimic."
  postgres_exec pg_restore --list < "$EXTRACT_DIR/database.dump" > /dev/null 2>&1 || die "Baza de date a serverului nu poate citi această copie (versiune prea veche de PostgreSQL sau fișier deteriorat). Nu am schimbat nimic."
  take_safety_copy

  if ! restore_prepared; then
    if [ "$RESTORE_STAGE" = "swap" ]; then
      warn "Aplicația rămâne oprită, pentru că datele sunt într-o stare mixtă: baza de date este cea din copie, fișierele nu. Fișierele de dinainte sunt în folderul .restore-old din volumul uploads (/app/uploads/.restore-old); nu îl ștergeți până nu se termină restaurarea."
      [ -z "$SAFETY_ARCHIVE" ] || warn "Revenirea: manage.sh restore $SAFETY_ARCHIVE"
      warn "Sau repetați aceeași restaurare după ce rezolvați eroarea de mai sus."
    else
      unstage_uploads
      if compose up -d --no-deps backend frontend >/dev/null 2>&1; then
        warn "Datele de acum nu au fost schimbate și aplicația a fost pornită din nou. .env nu a fost schimbat."
      else
        warn "Datele de acum nu au fost schimbate, dar aplicația nu a putut fi pornită. Porniți-o cu: docker compose -p $PROJECT_NAME up -d (în $DEPLOY_DIR)"
      fi
    fi
    [ -z "$SAFETY_ARCHIVE" ] || warn "Copia de siguranță a datelor de dinainte este păstrată: $SAFETY_ARCHIVE"
    exit 1
  fi
  set_update_record_aside
  if ! apply_secrets; then
    warn "Datele au fost restaurate, dar .env nu a putut fi actualizat cu secretele din copie, iar aplicația rămâne oprită. Rezolvați eroarea (spațiu, drepturi de scriere în $DEPLOY_DIR) și repetați aceeași restaurare: este sigur să o repetați."
    [ -z "$SAFETY_ARCHIVE" ] || warn "Copia de siguranță a datelor de dinainte: $SAFETY_ARCHIVE"
    exit 1
  fi
  [ -z "$SECRETS_PLAN" ] || say "Secretele din copie au fost puse în .env; fișierul vechi este în .env.before-restore."
  compose up -d --no-deps --force-recreate backend frontend >/dev/null || die "Pornirea aplicației a eșuat. Copia de siguranță a datelor de dinainte: ${SAFETY_ARCHIVE:-nu există}."
  if wait_healthy 180; then
    say "Restaurarea s-a terminat. Aplicația rulează."
  else
    warn "Datele au fost restaurate, dar aplicația nu a ajuns în stare bună. Verificați: docker compose -p $PROJECT_NAME logs backend (în $DEPLOY_DIR)"
    [ -z "$SAFETY_ARCHIVE" ] || warn "Copia de siguranță a datelor de dinainte: $SAFETY_ARCHIVE"
    exit 1
  fi
  report_domain
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
