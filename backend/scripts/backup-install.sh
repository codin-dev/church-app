#!/bin/sh
# One backup archive of this install: the database, the uploads and (optionally) the secrets file.
# Configuration only through the environment:
#   BACKUP_DIR    where the archive is written (default /app/backups/install)
#   UPLOADS_DIR   uploads to include (default /app/uploads); a missing directory is normal on a fresh install
#   SECRETS_FILE  optional; when set it must exist, otherwise the backup fails
#   MANIFEST_FILE optional; a manifest.json (version, last migration, time) to store in the archive
#   BACKUP_NAME_PREFIX chapp-backup (default) or chapp-preupdate (the copy before an update; retention does not match it)
#   PG_TOOLS_DIR  folder with bin/ and lib/ of a matching pg_dump (default /opt/pgtools, used only when present)
#   PG*           connection for pg_dump (PGPASSWORD is read from the environment, never from the command line)
# Prints the archive's file name (no directory) as the last line of stdout.
set -euo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-/app/backups/install}"
UPLOADS_DIR="${UPLOADS_DIR:-/app/uploads}"
SECRETS_FILE="${SECRETS_FILE:-}"
MANIFEST_FILE="${MANIFEST_FILE:-}"
PG_TOOLS_DIR="${PG_TOOLS_DIR:-/opt/pgtools}"
NAME_PREFIX="${BACKUP_NAME_PREFIX:-chapp-backup}"
case "$NAME_PREFIX" in chapp-backup|chapp-preupdate) ;; *) echo "BACKUP_NAME_PREFIX is not allowed" >&2; exit 1 ;; esac

if [ -n "$SECRETS_FILE" ] && [ ! -f "$SECRETS_FILE" ]; then
  echo "SECRETS_FILE is set but the file does not exist" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
# Runs never overlap (the service holds a lock), so any work folder still here was left by a killed run
rm -rf "$BACKUP_DIR"/.backup-work.*
# Private (mode 700) work directory inside the target, so the final move stays on one filesystem
WORK="$(mktemp -d "$BACKUP_DIR/.backup-work.XXXXXX")"
CHILD=""
cleanup() { rm -rf "$WORK"; }
on_signal() {
  if [ -n "$CHILD" ]; then kill "$CHILD" 2>/dev/null || true; fi
  cleanup
  exit 143
}
trap cleanup EXIT
trap on_signal TERM INT HUP

# Every long step runs in the background so a signal is handled at once, not after the step ends
run_step() {
  "$@" &
  CHILD=$!
  wait "$CHILD"
  CHILD=""
}

# The matching pg_dump brings its own libraries; they are visible to this one command only
if [ -x "$PG_TOOLS_DIR/bin/pg_dump" ]; then
  run_step env LD_LIBRARY_PATH="$PG_TOOLS_DIR/lib" "$PG_TOOLS_DIR/bin/pg_dump" --format=custom --no-password --file="$WORK/database.dump"
else
  run_step pg_dump --format=custom --no-password --file="$WORK/database.dump"
fi

# The archive is built straight from the uploads folder, through a link in the work folder (no copy).
# "uploads/." makes tar enter the link, and tar stores the links inside the uploads as links (no -h)
set -- database.dump
if [ -d "$UPLOADS_DIR" ]; then
  # The restore refuses anything but plain files and folders, so an archive with a link inside cannot be restored
  if [ -n "$(find "$UPLOADS_DIR" -type l 2>/dev/null | head -n 1)" ]; then
    echo "Warning: the uploads hold a symbolic link; restore.sh refuses such an archive. Replace the link with the file itself." >&2
  fi
  ln -s "$UPLOADS_DIR" "$WORK/uploads"
  set -- "$@" uploads/.
fi
if [ -n "$SECRETS_FILE" ]; then
  cp "$SECRETS_FILE" "$WORK/secrets.env"
  set -- "$@" secrets.env
fi

if [ -n "$MANIFEST_FILE" ]; then
  cp "$MANIFEST_FILE" "$WORK/manifest.json"
  set -- "$@" manifest.json
fi

NAME="$NAME_PREFIX-$(date -u +%Y%m%dT%H%M%SZ)-${WORK##*.}.tar.gz"
# restore.sh uses these two folders on the uploads volume while it works; they must never come back from an archive
run_step tar -czf "$WORK/$NAME" -C "$WORK" \
  --exclude='*/.restore-staging' --exclude='*/.restore-staging/*' --exclude='*/.restore-old*' --exclude='*/.restore-old*/*' \
  "$@"
mv "$WORK/$NAME" "$BACKUP_DIR/$NAME"
echo "$NAME"
