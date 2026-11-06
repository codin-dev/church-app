#!/usr/bin/env bash
# Backups of this install, started by hand or by the schedule: manage.sh backup [run|schedule|unschedule|list].
# The archive is made inside the backend container (database, uploads, secrets and a manifest) and stays in the
# `backups` volume. When all BACKUP_S3_* settings are in .env it is also copied to the S3 bucket with a pinned rclone.
set -euo pipefail
DEPLOY_DIR="${DEPLOY_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
# shellcheck source=lib.sh
. "$DEPLOY_DIR/lib.sh"

# Fixed by the Compose file; the archive holds secrets in plain text and belongs to the app user (uid 1001)
CONTAINER_BACKUP_DIR="/app/backups/install"
# The backups volume of this stack (mounted at /app/backups in the backend), shown read-only to rclone for the upload
BACKUPS_VOLUME="${PROJECT_NAME}_backups"
RCLONE_IMAGE="${RCLONE_IMAGE:-rclone/rclone:1.68.2}"
# One schedule per Compose project: the default project keeps the plain names, another one gets its name added
SCHEDULE_NAME="church-app-backup"
[ "$PROJECT_NAME" = "church-app" ] || SCHEDULE_NAME="church-app-backup-$PROJECT_NAME"
CRON_FILE="${BACKUP_CRON_DIR:-/etc/cron.d}/$SCHEDULE_NAME"
LOG_FILE="${BACKUP_LOG_FILE:-/var/log/$SCHEDULE_NAME.log}"
ARCHIVE_PATTERN='^chapp-(backup|preupdate)-[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9]+\.tar\.gz$'
# Exit code of backup-run.js when another backup holds the database lock (BACKUP_BUSY_EXIT_CODE in the backend)
BACKUP_BUSY_EXIT=75
CRON_MODE=""

# In a scheduled run every line starts with the time, so the log can be read later
out() { if [ -n "$CRON_MODE" ]; then printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; else printf '%s\n' "$*"; fi; }
fail() { out "$*" >&2; exit 1; }

backend_exec() { compose exec -T -u "$APP_UID" backend "$@"; }

s3_configured() { [ -n "${BACKUP_S3_ENDPOINT:-}${BACKUP_S3_BUCKET:-}${BACKUP_S3_ACCESS_KEY:-}${BACKUP_S3_SECRET_KEY:-}" ]; }

# All four settings or none: half a setup would silently leave the copy on this server
check_s3_settings() {
  s3_configured || return 0
  local name
  for name in BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY; do
    [ -n "${!name:-}" ] || fail "Setarea $name lipsește din .env. Completați toate cele patru setări BACKUP_S3_* sau ștergeți-le pe toate."
  done
}

# rclone in a throwaway container. The keys go in through the environment (-e NAME takes the value from this
# process), never as arguments. $1 is the volume to show to rclone at /data (read-only) when there is one.
rclone_run() {
  local mount="$1"; shift
  export RCLONE_CONFIG_S3_TYPE=s3 RCLONE_CONFIG_S3_PROVIDER=Other
  export RCLONE_CONFIG_S3_ENDPOINT="$BACKUP_S3_ENDPOINT"
  export RCLONE_CONFIG_S3_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY"
  export RCLONE_CONFIG_S3_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY"
  # The bucket exists already; keys that may only write objects must not be asked to create or check it
  export RCLONE_CONFIG_S3_NO_CHECK_BUCKET=true
  local region=()
  if [ -n "${BACKUP_S3_REGION:-}" ]; then
    export RCLONE_CONFIG_S3_REGION="$BACKUP_S3_REGION"
    region=(-e RCLONE_CONFIG_S3_REGION)
  fi
  local volume=()
  [ -z "$mount" ] || volume=(-v "$mount:/data:ro")
  docker run --rm 9>&- -e RCLONE_LOG_LEVEL=ERROR \
    -e RCLONE_CONFIG_S3_TYPE -e RCLONE_CONFIG_S3_PROVIDER -e RCLONE_CONFIG_S3_ENDPOINT \
    -e RCLONE_CONFIG_S3_ACCESS_KEY_ID -e RCLONE_CONFIG_S3_SECRET_ACCESS_KEY -e RCLONE_CONFIG_S3_NO_CHECK_BUCKET \
    ${region[@]+"${region[@]}"} \
    ${volume[@]+"${volume[@]}"} "$RCLONE_IMAGE" "$@"
}

remote_dir() { printf 's3:%s/church-app-backups' "$BACKUP_S3_BUCKET"; }

# A whole number of 1 or more without leading zeros; anything else is 7 (same rule as the backend)
backup_keep() { if [[ "${BACKUP_KEEP:-}" =~ ^[1-9][0-9]*$ ]]; then printf '%s' "$BACKUP_KEEP"; else printf '7'; fi; }

# What rclone said, indented, with the keys blanked out in case a message repeats them, and any user:password
# written inside an address (the endpoint as https://user:pass@host) replaced by ***
scrub() {
  local text="$1"
  text="${text//"$BACKUP_S3_SECRET_KEY"/***}"
  text="${text//"$BACKUP_S3_ACCESS_KEY"/***}"
  printf '%s' "$text" | sed -E 's#//[^/@[:space:]]*@#//***@#g; s/^/    /'
}

# Keeps the newest BACKUP_KEEP archives in the bucket; the one just uploaded is never removed.
# A problem here is only a warning: the backup itself is made and uploaded.
prune_remote() {
  local keep just_made="$1" name index=0 raw listing reason
  keep="$(backup_keep)"
  if ! raw="$(rclone_run "" lsf "$(remote_dir)" 2>&1)"; then
    out "Atenție: lista din S3 nu a putut fi citită, copiile vechi nu au fost curățate."
    out "$(scrub "$raw")"
    return 0
  fi
  listing="$(printf '%s\n' "$raw" | grep -E "$ARCHIVE_PATTERN" | sort -r || true)"
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    index=$((index + 1))
    [ "$index" -gt "$keep" ] || continue
    [ "$name" != "$just_made" ] || continue
    if reason="$(rclone_run "" deletefile "$(remote_dir)/$name" 2>&1)"; then
      out "Copie veche ștearsă din S3: $name"
    else
      out "Atenție: copia veche $name nu a putut fi ștearsă din S3."
      out "$(scrub "$reason")"
    fi
  done <<< "$listing"
}

upload_remote() {
  local file="$1"
  # rclone reads the archive where it is, in the backups volume: no copy with secrets in it is made on the host
  local reason
  if ! reason="$(rclone_run "$BACKUPS_VOLUME" copyto --retries 2 --low-level-retries 3 --contimeout 20s "/data/install/$file" "$(remote_dir)/$file" 2>&1)"; then
    out "Încărcarea în S3 a eșuat. Copia $file rămâne pe acest server. Verificați BACKUP_S3_* din .env și conexiunea la internet." >&2
    out "Răspuns de la rclone:" >&2
    out "$(scrub "$reason")" >&2
    return 1
  fi
  out "Copia $file a fost încărcată în S3 (bucket $BACKUP_S3_BUCKET)."
  prune_remote "$file"
}

need_docker() { command -v docker >/dev/null 2>&1 || fail "Docker nu este instalat sau nu este în PATH. Rulați install.sh sau instalați Docker."; }

do_backup() {
  need_docker
  load_env
  check_s3_settings
  [ -n "$(compose ps -q backend 2>/dev/null | head -n 1 || true)" ] || fail "Serverul aplicației nu rulează. Porniți-l și încercați din nou."
  out "Pornesc copia de siguranță..."
  local file status=0 errors line
  # The backend's messages are kept apart, then shown line by line (with the time in a scheduled run)
  errors="$(mktemp)" || fail "Nu pot crea un fișier temporar. Verificați spațiul liber pe disc cu: df -h"
  file="$(backend_exec node dist/scripts/backup-run.js 2>"$errors" | tail -n 1)" || status=$?
  while IFS= read -r line || [ -n "$line" ]; do out "$line" >&2; done < "$errors"
  # 75: the database lock of the backups is taken (an older backend says so only in its message)
  if [ "$status" -ne 0 ] && { [ "$status" -eq "$BACKUP_BUSY_EXIT" ] || grep -q "deja în curs" "$errors"; }; then
    rm -f "$errors"
    fail "O altă copie de siguranță rulează chiar acum (din asistent sau din aplicație). Nu am făcut o copie nouă. Așteptați câteva minute și încercați din nou."
  fi
  rm -f "$errors"
  [ "$status" -eq 0 ] || fail "Copia de siguranță a eșuat. Verificați jurnalele serverului: docker compose -p $PROJECT_NAME logs backend (în $DEPLOY_DIR)"
  [[ "$file" =~ $ARCHIVE_PATTERN ]] || fail "Copia de siguranță a eșuat: răspuns neașteptat de la server."
  out "Copia $file a fost creată pe acest server."
  if s3_configured; then
    upload_remote "$file" || exit 1
  else
    out "Atenție: copia este doar pe acest server. Dacă serverul se pierde, se pierde și copia. Pentru o copie în afara serverului completați BACKUP_S3_* în .env."
  fi
}

do_list() {
  need_docker
  load_env
  # A throwaway container of the backend image reads the volume, so the list is right while the backend is stopped
  local names
  names="$(backend_tool sh -c '# list
[ ! -d /app/backups/install ] || ls -1 /app/backups/install' </dev/null)" ||
    fail "Nu am putut citi lista copiilor de pe acest server (imaginea aplicației sau Docker nu răspunde). Verificați cu: docker compose -p $PROJECT_NAME ps (în $DEPLOY_DIR). Copiile pot exista totuși în volumul de copii."
  say "Pe acest server:"
  printf '%s\n' "$names" | grep -E "$ARCHIVE_PATTERN" | sort -r | sed 's/^/  /' || true
  if s3_configured; then
    check_s3_settings
    say "În S3 (bucket ${BACKUP_S3_BUCKET}):"
    # rclone's own lines may repeat a key: they are never shown as they are, only scrubbed below a short line
    local listing
    if ! listing="$(rclone_run "" lsf "$(remote_dir)" 2>&1)"; then
      say "Atenție: lista din S3 nu a putut fi citită. Verificați BACKUP_S3_* din .env și conexiunea la internet."
      say "$(scrub "$listing")"
      return 0
    fi
    printf '%s\n' "$listing" | grep -E "$ARCHIVE_PATTERN" | sort -r | sed 's/^/  /' || true
  fi
}

# Before schedules were per project, a schedule made under another CHURCH_PROJECT went into the default file without
# the name, so it backs up the default project (or fails) every night. Only reported: it may belong to a default install.
warn_old_schedule() {
  local old="${BACKUP_CRON_DIR:-/etc/cron.d}/church-app-backup"
  [ "$PROJECT_NAME" != "church-app" ] && [ -f "$old" ] || return 0
  grep -E '^[0-9*]' "$old" 2>/dev/null | grep -qv 'CHURCH_PROJECT=' || return 0
  warn "Atenție: programarea veche $old nu poartă CHURCH_PROJECT, deci rulează pentru proiectul church-app, nu pentru $PROJECT_NAME. Dacă pe acest server nu există o instalare church-app, ștergeți-o cu: sudo rm $old"
}

do_schedule() {
  local time="${1:-03:00}"
  [[ "$time" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || die "Ora trebuie scrisă HH:MM, de exemplu 03:00."
  local hour="${BASH_REMATCH[1]}" minute="${BASH_REMATCH[2]}"
  [[ "$DEPLOY_DIR" =~ ^[A-Za-z0-9_./-]+$ ]] || die "Calea $DEPLOY_DIR conține caractere care nu pot fi folosite în programare."
  # The name goes into the cron line and the cron file name (cron skips files with a dot): what Compose allows, without dots
  [[ "$PROJECT_NAME" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die "Numele proiectului CHURCH_PROJECT=$PROJECT_NAME nu poate fi folosit în programare: doar litere mici, cifre, - și _, începând cu o literă sau o cifră."
  [ -d "$(dirname "$CRON_FILE")" ] || die "Programarea are nevoie de cron, care nu este instalat pe acest server."
  # Cron starts with a short PATH: the folder of the docker found now goes in front
  command -v docker >/dev/null 2>&1 || die "Docker nu este instalat sau nu este în PATH. Rulați install.sh sau instalați Docker."
  local docker_dir
  docker_dir="$(dirname "$(command -v docker)")"
  [[ "$docker_dir" =~ ^[A-Za-z0-9_./-]+$ ]] || die "Calea către Docker ($docker_dir) conține caractere care nu pot fi folosite în programare."
  local temp
  temp="$(mktemp "$CRON_FILE.XXXXXX")" || die "Nu pot scrie $CRON_FILE. Rulați comanda cu sudo."
  {
    echo "# Written by manage.sh backup schedule. Remove with: manage.sh backup unschedule"
    echo "SHELL=/bin/bash"
    echo "PATH=$docker_dir:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    # The project name travels with the command: cron does not know the environment of the person who scheduled it
    echo "$((10#$minute)) $((10#$hour)) * * * root CHURCH_PROJECT=$PROJECT_NAME $DEPLOY_DIR/manage.sh backup run --cron >> $LOG_FILE 2>&1"
  } > "$temp"
  chmod 644 "$temp"
  mv "$temp" "$CRON_FILE"
  warn_old_schedule
  say "Copia de siguranță este programată zilnic la $time. Jurnal: $LOG_FILE"
  load_env
  s3_configured || say "Atenție: copiile rămân doar pe acest server. Pentru o copie în afara serverului completați BACKUP_S3_* în .env."
}

do_unschedule() {
  warn_old_schedule
  if [ -f "$CRON_FILE" ]; then
    rm -f "$CRON_FILE"
    say "Programarea copiilor de siguranță a fost oprită."
  else
    say "Nu există nicio programare de oprit."
  fi
}

action="${1:-run}"
[ "$#" -eq 0 ] || shift
case "$action" in
  run)
    if [ "${1:-}" = "--cron" ]; then
      CRON_MODE=1
      # Every line the shared helpers print also starts with the time
      warn() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >&2; }
    fi
    # In a scheduled run there is no terminal and another operation may hold the lock: acquire_lock refuses with a message, which the schedule writes to the log
    acquire_lock
    do_backup ;;
  schedule) do_schedule "$@" ;;
  unschedule) do_unschedule ;;
  list) do_list ;;
  *) die "Folosire: manage.sh backup [run | schedule [HH:MM] | unschedule | list]" ;;
esac
