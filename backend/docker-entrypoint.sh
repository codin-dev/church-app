#!/bin/sh
set -e

# ------------------------------------------------------------
# UPLOADS DIRECTORY SETUP
# ------------------------------------------------------------
# The /app/uploads directory is a bind mount from the host.
# When Docker auto-creates the host directory it is owned by
# root, so the non-root appuser cannot create subdirectories.
# We run this script as root, create/fix the directories, then
# drop to appuser via su-exec for the actual application.
# ------------------------------------------------------------
UPLOADS_DIR=/app/uploads
# restore.sh leaves these behind when it is stopped or fails. The staging folder is only a copy of the archive and
# goes. A .restore-old* folder can hold the only copy of the previous files: it is never deleted here, only reported.
rm -rf "$UPLOADS_DIR/.restore-staging"
for old in "$UPLOADS_DIR"/.restore-old*; do
    [ -e "$old" ] || continue
    echo "WARNING: Atenție: folderul $old conține fișierele de dinainte ale unei restaurări întrerupte. Verificați-l și ștergeți-l când nu mai este nevoie de el."
done
mkdir -p \
    "$UPLOADS_DIR/certificates" \
    "$UPLOADS_DIR/registrations" \
    "$UPLOADS_DIR/documents" \
    "$UPLOADS_DIR/exports" \
    "$UPLOADS_DIR/imports" \
    "$UPLOADS_DIR/branding"
chown -R appuser:appgroup "$UPLOADS_DIR"

# The setup wizard's test backup runs as appuser and writes to this subfolder only. The parent (/app/backups,
# a host folder the nightly host backups write to as another user) is never chowned.
BACKUP_DIR="${BACKUP_DIR:-/app/backups/install}"
# An optional feature must not take the app down: warn and carry on
if ! { mkdir -p "$BACKUP_DIR" && chown appuser:appgroup "$BACKUP_DIR"; }; then
    echo "WARNING: could not prepare $BACKUP_DIR; the setup wizard's test backup may not work"
fi

# A stop or kill during a test backup can leave the dump and the secrets behind: remove them
# (runs never overlap and none is running before the app starts)
rm -rf "$BACKUP_DIR"/.backup-work.* /tmp/chapp-secrets-* /tmp/chapp-manifest-* || true

echo "🔄 Starting database migrations..."

# Run migrations as appuser
su-exec appuser node dist/scripts/migrate.js

if [ $? -eq 0 ]; then
  echo "✅ Migrations completed successfully"
else
  echo "❌ Migration failed"
  exit 1
fi

echo "🚀 Starting application..."

# Start the application as appuser
exec su-exec appuser node dist/src/index.js
