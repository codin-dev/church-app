#!/usr/bin/env bash
# Rehearsal: move an existing instance from the old code (origin/main) to the new code, on made-up data only.
#   1. old code: migrations, an admin, a saved email password, a passkey row, a session, uploads
#   2. data move as Coolify's Raw mode needs it: pg_dump / pg_restore into a new database, uploads copied into a named volume
#   3. new code with the same secrets: the checks below
# What runs: throwaway postgres containers and Docker volumes (prefix t11mig), the backend sources of both versions run
# directly with ts-node (no image build). The frontend is not started. Real images are proved in the release test.
# Usage: bash deploy/tests/migrate-existing.sh        (OLD_REF=origin/main, KEEP=1 keeps the containers for a look)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OLD_REF="${OLD_REF:-origin/main}"
P=t11mig
WORK="$(mktemp -d "${TMPDIR:-/tmp}/${P}.XXXXXX")"
OLD_SRC="$WORK/old"
PIDS=()
FAILED=0
FINISHED=0

# Throwaway secrets, made fresh for every run; they live only in this process and in $WORK
rand() { openssl rand -hex "$1"; }
DB_USER=church_user; DB_NAME=church_db; DB_PASSWORD="$(rand 12)"
JWT_SECRET="$(rand 32)"; JWT_REFRESH_SECRET="$(rand 32)"
EMAIL_KEY="$(rand 32)"; CERT_SECRET="$(rand 32)"
# The old seed (backend/seeds, made-up people on @local.test) creates this administrator
ADMIN_EMAIL="admin@local.test"; ADMIN_PASSWORD="Rehearsal1pass"
PASSKEY_EMAIL="membru@local.test"
EMAIL_APP_PASSWORD="made-up-smtp-secret-$(rand 4)"
DOMAIN="church.example.test"
OLD_PORT=55411; NEW_PORT=55412; API_OLD=3411; API_NEW=3412

say() { printf '%s\n' "$*" >&2; }
ok() { printf 'ok - %s\n' "$1"; }
bad() { printf 'not ok - %s\n' "$1"; [ -z "${2:-}" ] || printf '    %s\n' "$2"; FAILED=$((FAILED + 1)); }
check() { # check "title" command...   (the command's output is shown only when it fails)
  local title="$1"; shift
  # Not in a subshell: the checks start and stop servers and keep their pids
  if "$@" >"$WORK/check.out" 2>&1; then ok "$title"; else bad "$title" "$(tail -5 "$WORK/check.out" | tr '\n' ' ')"; fi
}

cleanup() {
  local code=$?
  # Reaching the end is part of the result: a script that stops early must not look like a pass
  [ "$code" -ne 0 ] || [ "$FINISHED" = 1 ] || { echo "the rehearsal stopped before its last check" >&2; code=1; }
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done
  [ "${KEEP:-}" != 1 ] || say "kept: $WORK"
  if [ "${KEEP:-}" != 1 ]; then
    docker rm -f "$P-old-db" "$P-new-db" >/dev/null 2>&1 || true
    docker volume rm "$P-uploads" "$P-postgres_data" >/dev/null 2>&1 || true
    git -C "$ROOT" worktree remove --force "$OLD_SRC" >/dev/null 2>&1 || true
    rm -rf "$WORK"
  fi
  exit "$code"
}
# The ports are checked before the cleanup trap exists: a refused start must not remove the objects of a run that is already going
for port in $OLD_PORT $NEW_PORT $API_OLD $API_NEW 3499; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then rm -rf "$WORK"; echo "port $port is already in use; nothing was started" >&2; exit 2; fi
done
trap cleanup EXIT
trap 'exit 143' TERM INT HUP

jq_() { node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));const v=(function(){return eval(process.argv[1])})();console.log(typeof v==="object"?JSON.stringify(v):v)' "$1"; }
sql() { docker exec -i "$1" psql -U "$DB_USER" -d "${3:-$DB_NAME}" -tAq -v ON_ERROR_STOP=1 -c "$2"; }
# The doc's step that makes a restored COPY unable to reach real people (email host dead, no push subscriptions).
# It names its target and refuses any container that is not one of this rehearsal's.
neutralize_copy() { # container database
  case "$1" in "$P"-*) ;; *) echo "refusing to neutralize $1: not a rehearsal container" >&2; return 1 ;; esac
  sql "$1" "UPDATE email_settings SET host='127.0.0.1', port=9" "$2" >/dev/null
  sql "$1" "DELETE FROM push_subscriptions" "$2" >/dev/null
}
api() { curl -s -m 20 "$@"; }

# $1 source dir, $2 port, $3 db port, $4 log, then VAR=value pairs. Runs the backend with ts-node (no build).
start_backend() {
  local dir="$1" port="$2" dbport="$3" log="$4"; shift 4
  ( cd "$dir/backend" && exec env -i PATH="$PATH" HOME="$WORK" NODE_ENV=production PORT="$port" TS_NODE_TRANSPILE_ONLY=1 \
      DB_HOST=127.0.0.1 DB_PORT="$dbport" DB_USER="$DB_USER" DB_NAME="$DB_NAME" DB_PASSWORD="$DB_PASSWORD" \
      JWT_SECRET="$JWT_SECRET" JWT_REFRESH_SECRET="$JWT_REFRESH_SECRET" EMAIL_SETTINGS_ENCRYPTION_KEY="$EMAIL_KEY" \
      PUBLIC_CERTIFICATE_VERIFICATION_SECRET="$CERT_SECRET" VAPID_PUBLIC_KEY="$VAPID_PUBLIC" VAPID_PRIVATE_KEY="$VAPID_PRIVATE" \
      DB_CONNECT_MAX_RETRIES=3 DB_CONNECT_RETRY_DELAY_MS=500 UPLOAD_DIR="$WORK/uploads-run" "$@" \
      node ./node_modules/ts-node/dist/bin.js src/index.ts ) >"$log" 2>&1 &
  LAST_PID=$!
  PIDS+=("$LAST_PID")
  for _ in $(seq 1 90); do
    api -o /dev/null "http://127.0.0.1:$port/health" && return 0
    kill -0 "$LAST_PID" 2>/dev/null || return 1
    sleep 1
  done
  return 1
}
stop_backend() { kill "$1" 2>/dev/null || true; wait "$1" 2>/dev/null || true; }

# Runs one of the backend's own scripts (migrate, create-admin) with the same variables
run_script() {
  local dir="$1" dbport="$2"; shift 2
  ( cd "$dir/backend" && env -i PATH="$PATH" HOME="$WORK" NODE_ENV=production TS_NODE_TRANSPILE_ONLY=1 \
      DB_HOST=127.0.0.1 DB_PORT="$dbport" DB_USER="$DB_USER" DB_NAME="$DB_NAME" DB_PASSWORD="$DB_PASSWORD" \
      EMAIL_SETTINGS_ENCRYPTION_KEY="$EMAIL_KEY" ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" \
      DB_CONNECT_MAX_RETRIES=5 DB_CONNECT_RETRY_DELAY_MS=500 \
      node ./node_modules/ts-node/dist/bin.js "$@" )
}

start_db() { # name port
  docker rm -f "$1" >/dev/null 2>&1 || true
  docker run -d --name "$1" -e POSTGRES_USER="$DB_USER" -e POSTGRES_PASSWORD="$DB_PASSWORD" -e POSTGRES_DB="$DB_NAME" \
    ${3:+-v "$3:/var/lib/postgresql/data"} -p "127.0.0.1:$2:5432" postgres:15-alpine >/dev/null
  for _ in $(seq 1 60); do docker exec "$1" pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1 && sleep 1 && return 0; sleep 1; done
  return 1
}

# ---------------------------------------------------------------- setup
say "== old code from $OLD_REF"
git -C "$ROOT" worktree add --detach "$OLD_SRC" "$OLD_REF" >/dev/null 2>&1
ln -s "$ROOT/backend/node_modules" "$OLD_SRC/backend/node_modules"
# The new sources are copied without .env files: dotenv would read the developer's own settings from the folder it runs in
NEW_SRC="$WORK/new"
mkdir -p "$NEW_SRC" "$WORK/uploads-run"
tar -C "$ROOT" --exclude='backend/node_modules' --exclude='backend/dist' --exclude='backend/uploads' --exclude='.env*' -cf - backend | tar -C "$NEW_SRC" -xf -
ln -s "$ROOT/backend/node_modules" "$NEW_SRC/backend/node_modules"
read -r VAPID_PUBLIC VAPID_PRIVATE < <(cd "$ROOT/backend" && node -e 'const k=require("web-push").generateVAPIDKeys();console.log(k.publicKey,k.privateKey)')

say "== old instance: migrations, admin, saved email password, passkey, session, uploads"
start_db "$P-old-db" "$OLD_PORT"
# The old repository's own seed: it runs the old migrations, then fills members, positions, registrations, letters ... with made-up data
( cd "$OLD_SRC/backend" && env -i PATH="$PATH" HOME="$WORK" NODE_ENV=development ALLOW_DB_RESET=local TS_NODE_TRANSPILE_ONLY=1 \
    DB_HOST=127.0.0.1 DB_PORT="$OLD_PORT" DB_USER="$DB_USER" DB_NAME="$DB_NAME" DB_PASSWORD="$DB_PASSWORD" \
    node ./node_modules/ts-node/dist/bin.js seeds/reset.ts ) >"$WORK/old-seed.log" 2>&1 || { tail -15 "$WORK/old-seed.log" >&2; exit 1; }
# The seed has its own password: the rehearsal sets a throwaway one so that nothing of the seed is repeated here
PASSWORD_HASH="$(cd "$ROOT/backend" && node -e 'require("bcrypt").hash(process.argv[1],10).then(console.log)' "$ADMIN_PASSWORD")"
sql "$P-old-db" "UPDATE users SET password='$PASSWORD_HASH'"
OLD_APPLIED="$(sql "$P-old-db" "SELECT count(*) FROM pgmigrations")"
OLD_MEMBERS="$(sql "$P-old-db" "SELECT count(*) FROM members")"
OLD_POSITIONS="$(sql "$P-old-db" "SELECT count(DISTINCT church_position) FROM members WHERE church_position IS NOT NULL AND btrim(church_position) <> ''")"
OLD_REQUESTS="$(sql "$P-old-db" "SELECT count(*) FROM registration_requests WHERE commitments_accepted_at IS NOT NULL")"
# One push subscription of a made-up browser, as a live instance has
sql "$P-old-db" "INSERT INTO push_subscriptions (user_id,endpoint,p256dh,auth) SELECT id,'https://push.example.test/made-up','k','a' FROM users WHERE email='$PASSKEY_EMAIL'"
say "   old seed: $OLD_MEMBERS members, $OLD_POSITIONS positions, $OLD_REQUESTS requests with accepted commitments"
[ "$OLD_MEMBERS" -gt 10 ] && [ "$OLD_POSITIONS" -gt 0 ] && [ "$OLD_REQUESTS" -gt 0 ] || { echo "the old seed made too little: $OLD_MEMBERS members, $OLD_POSITIONS positions, $OLD_REQUESTS requests" >&2; exit 1; }
# The ciphertext is written by the OLD code's own service, so a format change in the new one would show
cat >"$OLD_SRC/backend/encrypt-check.js" <<'JS'
require('ts-node/register/transpile-only');
const { encryptEmailPassword } = require('./src/services/EmailSettingsService');
console.log(encryptEmailPassword(process.argv[2]));
JS
ENCRYPTED="$(cd "$OLD_SRC/backend" && env -i PATH="$PATH" HOME="$WORK" EMAIL_SETTINGS_ENCRYPTION_KEY="$EMAIL_KEY" node encrypt-check.js "$EMAIL_APP_PASSWORD" | tail -1)"
rm -f "$OLD_SRC/backend/encrypt-check.js"
sql "$P-old-db" "INSERT INTO email_settings (id,host,port,secure,username,password_encrypted,sender_name,sender_email)
  VALUES (1,'smtp.example.test',587,false,'sender@church.example.test','$ENCRYPTED','Church','sender@church.example.test')"
# Today's identity is only a name; the colours and the rest come later from the private SQL
sql "$P-old-db" "INSERT INTO church_settings (setting_key,setting_value) VALUES ('church_name','Example Church') ON CONFLICT (setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value"
sql "$P-old-db" "INSERT INTO webauthn_credentials (user_id,credential_id,public_key,counter,device_name)
  SELECT id,'made-up-credential-id',decode('00','hex'),0,'Rehearsal key' FROM users WHERE email='$PASSKEY_EMAIL'"
# The old way of setting the passkey origin: variables in the env file of the old stack
OLD_ENV=(WEBAUTHN_RP_ID="$DOMAIN" WEBAUTHN_ORIGIN="https://$DOMAIN" FRONTEND_URL="https://$DOMAIN")
start_backend "$OLD_SRC" "$API_OLD" "$OLD_PORT" "$WORK/old-backend.log" "${OLD_ENV[@]}" || { cat "$WORK/old-backend.log" >&2; exit 1; }
OLD_PID=$LAST_PID
LOGIN="$(api -X POST "http://127.0.0.1:$API_OLD/api/v1/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}")"
printf '%s' "$LOGIN" | grep -q '"accessToken"' || { echo "old login answered: $LOGIN" | cut -c1-300 >&2; exit 1; }
OLD_ACCESS="$(printf '%s' "$LOGIN" | jq_ 'j.data.accessToken || j.data.tokens.accessToken')"
OLD_REFRESH="$(printf '%s' "$LOGIN" | jq_ 'j.data.refreshToken || j.data.tokens.refreshToken')"
OLD_RPID="$(api -X POST "http://127.0.0.1:$API_OLD/api/v1/auth/webauthn/login/options" -H 'Content-Type: application/json' -d "{\"email\":\"$PASSKEY_EMAIL\"}" | jq_ 'j.data.options ? j.data.options.rpId : (j.data.rpId || j.rpId)')"
stop_backend "$OLD_PID"
[ -n "$OLD_ACCESS" ] && [ "$OLD_ACCESS" != undefined ] || { say "old login failed: $LOGIN"; exit 1; }

# Uploads as the old stack has them: a host folder, files owned by someone else than the app user
mkdir -p "$WORK/bind-uploads/branding" "$WORK/bind-uploads/certificates"
head -c 4096 /dev/urandom >"$WORK/bind-uploads/branding/logo.png"
head -c 2048 /dev/urandom >"$WORK/bind-uploads/certificates/made-up-certificate.pdf"
chmod 600 "$WORK"/bind-uploads/*/*
LOGO_SUM="$(shasum -a 256 "$WORK/bind-uploads/branding/logo.png" | cut -d' ' -f1)"

say "== data move: dump and restore, uploads copied into a named volume"
docker exec "$P-old-db" pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc >"$WORK/old.dump"
docker volume create "$P-postgres_data" >/dev/null
start_db "$P-new-db" "$NEW_PORT" "$P-postgres_data"
docker exec -i "$P-new-db" pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --exit-on-error <"$WORK/old.dump"
docker volume create "$P-uploads" >/dev/null
# As `cp -a` or a root shell on the server would leave them: root-owned, private
docker run --rm -v "$P-uploads:/to" -v "$WORK/bind-uploads:/from:ro" alpine:3.22 sh -c 'cp -a /from/. /to/ && chown -R 0:0 /to && chmod -R go-rwx /to'

# ---------------------------------------------------------------- new code
say "== new code"
echo "-- the private SQL, in its real shape with made-up values (the author's own file is never used here)" >"$WORK/identity.sql"
cat >>"$WORK/identity.sql" <<'SQL'
BEGIN;
INSERT INTO church_settings (setting_key, setting_value, updated_at) VALUES
  ('church_short_name', 'Example', CURRENT_TIMESTAMP),
  ('church_locality', 'Exampleville', CURRENT_TIMESTAMP),
  ('church_address', '1 Example Street', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP
  WHERE church_settings.setting_value IS NULL OR btrim(church_settings.setting_value) = '';
INSERT INTO church_settings (setting_key, setting_value, updated_at) VALUES
  ('church_primary_color', '#123456', CURRENT_TIMESTAMP),
  ('church_accent_color', '#654321', CURRENT_TIMESTAMP)
ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP;
COMMIT;
SQL

# Before the first start of the new code: as the doc does on a copy
[ "$(sql "$P-new-db" "SELECT count(*) FROM push_subscriptions")" = 1 ] || { echo "the copy lost its made-up subscription on the way" >&2; exit 1; }
neutralize_copy "$P-new-db" "$DB_NAME"
run_script "$NEW_SRC" "$NEW_PORT" scripts/migrate.ts >"$WORK/new-migrate.log" 2>&1 && MIGRATE_OK=1 || MIGRATE_OK=0
# The new variables, as compose.coolify.yml passes them: no WEBAUTHN_* and no FRONTEND_URL, the address is PUBLIC_URL only
NEW_ENV=(PUBLIC_URL="https://$DOMAIN")
start_backend "$NEW_SRC" "$API_NEW" "$NEW_PORT" "$WORK/new-backend.log" "${NEW_ENV[@]}" || { cat "$WORK/new-backend.log" >&2; exit 1; }
NEW_PID=$LAST_PID
BASE="http://127.0.0.1:$API_NEW/api/v1"

wizard_closed() { [ "$(api "$BASE/setup/status" | jq_ 'j.data.required')" = false ] && [ "$(api "$BASE/setup/status" | jq_ 'j.data.adminExists')" = true ]; }
check "the wizard stays closed on an existing instance" wizard_closed
all_migrations_apply() {
  [ "$MIGRATE_OK" = 1 ] || { tail -5 "$WORK/new-migrate.log"; return 1; }
  local missing
  missing="$(comm -23 <(cd "$NEW_SRC/backend/migrations" && ls | sed -E 's/\.(sql|js)$//' | grep -v '^seed$' | sort) \
    <(sql "$P-new-db" "SELECT regexp_replace(name,'\.(sql|js)$','') FROM pgmigrations" | sort) | grep -v '^1735779000000_' || true)"
  [ -z "$missing" ] || { echo "not applied: $missing"; return 1; }
  # The migrations that transform rows ran over the seeded people: same members, every position has a servant type
  [ "$(sql "$P-new-db" "SELECT count(*) FROM members")" = "$OLD_MEMBERS" ] || { echo "members changed"; return 1; }
  # Migration 081 gives every request that accepted commitments a copy of the list
  [ "$(sql "$P-new-db" "SELECT count(*) FROM registration_requests WHERE commitments_accepted_at IS NOT NULL AND commitments_text IS NULL")" = 0 ] || { echo "a request has no commitments snapshot"; return 1; }
  {
    [ "$(sql "$P-new-db" "SELECT count(*) FROM servant_types")" -ge 1 ] || { echo "no servant types made from $OLD_POSITIONS positions"; return 1; }
    [ "$(sql "$P-new-db" "SELECT count(DISTINCT m.church_position) FROM members m WHERE btrim(coalesce(m.church_position,'')) <> '' AND NOT EXISTS (SELECT 1 FROM servant_types t WHERE t.name = m.church_position)")" = 0 ] || { echo "a position has no servant type"; return 1; }
  }
  [ "$(sql "$P-new-db" "SELECT count(*) FROM pgmigrations")" -gt "$OLD_APPLIED" ] &&
    [ "$(sql "$P-new-db" "SELECT count(*) FROM (SELECT name FROM pgmigrations GROUP BY name HAVING count(*)>1) d")" = 0 ]
}
check "all migrations apply on the old history" all_migrations_apply
identity_from_settings() {
  # An address the seed already filled is kept (the private SQL fills only empty values); an empty one takes the made-up one
  local address; address="$(sql "$P-new-db" "SELECT coalesce(btrim(setting_value),'') FROM church_settings WHERE setting_key='church_address'")"
  [ -n "$address" ] || address="1 Example Street"
  sql "$P-new-db" "$(cat "$WORK/identity.sql" | grep -Ev '^(--|.?.?(un)?restrict)')" >/dev/null
  # The settings cache lasts 60 seconds: the author restarts the backend, so does the rehearsal
  stop_backend "$NEW_PID"
  start_backend "$NEW_SRC" "$API_NEW" "$NEW_PORT" "$WORK/new-backend.log" "${NEW_ENV[@]}"; NEW_PID=$LAST_PID
  local id; id="$(api "$BASE/public/church")"
  [ "$(printf '%s' "$id" | jq_ 'j.data.shortName+"|"+j.data.locality+"|"+j.data.address+"|"+j.data.primaryColor+"|"+j.data.accentColor+"|"+j.data.name')" \
    = "Example|Exampleville|$address|#123456|#654321|Example Church" ] || { echo "$id"; return 1; }
}
check "church identity comes from settings after the private SQL" identity_from_settings
copy_is_neutralized() {
  [ "$(sql "$P-new-db" "SELECT host||':'||port FROM email_settings WHERE id=1")" = "127.0.0.1:9" ] || { echo "email host not dead"; return 1; }
  [ "$(sql "$P-new-db" "SELECT count(*) FROM push_subscriptions")" = 0 ] || { echo "subscriptions left"; return 1; }
  # The guard: another container is refused and nothing in the old database changed
  neutralize_copy "church_postgres" "$DB_NAME" 2>/dev/null && { echo "the guard let a foreign container through"; return 1; }
  [ "$(sql "$P-old-db" "SELECT host FROM email_settings WHERE id=1")" = smtp.example.test ] && [ "$(sql "$P-old-db" "SELECT count(*) FROM push_subscriptions")" = 1 ]
}
check "the copy is neutralized before its first start and the source is not" copy_is_neutralized
email_password_decrypts() {
  cat >"$NEW_SRC/backend/decrypt-check.js" <<'JS'
require('ts-node/register/transpile-only');
const { EmailSettingsService } = require('./src/services/EmailSettingsService');
new EmailSettingsService().getSettings().then(s => { console.log(s.appPassword); process.exit(0); }, e => { console.error(e.message); process.exit(1); });
JS
  local got
  got="$(cd "$NEW_SRC/backend" && env -i PATH="$PATH" HOME="$WORK" DB_HOST=127.0.0.1 DB_PORT="$NEW_PORT" DB_USER="$DB_USER" DB_NAME="$DB_NAME" \
    DB_PASSWORD="$DB_PASSWORD" EMAIL_SETTINGS_ENCRYPTION_KEY="$EMAIL_KEY" node decrypt-check.js | tail -1)"
  [ "$got" = "$EMAIL_APP_PASSWORD" ] || { echo "got: $(printf %s "$got" | tail -c 120)"; return 1; }
  # With another key the password cannot be read: the key from the old variables is what keeps it
  ( cd "$NEW_SRC/backend" && env -i PATH="$PATH" HOME="$WORK" DB_HOST=127.0.0.1 DB_PORT="$NEW_PORT" DB_USER="$DB_USER" DB_NAME="$DB_NAME" \
    DB_PASSWORD="$DB_PASSWORD" EMAIL_SETTINGS_ENCRYPTION_KEY="$(rand 32)" node decrypt-check.js ) >/dev/null 2>&1 && { echo "a different key also decrypts"; return 1; }
  return 0
}
check "the saved email password still decrypts" email_password_decrypts
existing_login_works() {
  [ "$(api -o /dev/null -w '%{http_code}' "$BASE/auth/me" -H "Authorization: Bearer $OLD_ACCESS")" = 200 ] || { echo "old access token refused"; return 1; }
  local refreshed
  refreshed="$(api -X POST "$BASE/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$OLD_REFRESH\"}")"
  [ "$(printf '%s' "$refreshed" | jq_ 'j.success')" = true ] || { echo "old refresh token refused: $refreshed"; return 1; }
  local login
  login="$(api -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}")"
  [ "$(printf '%s' "$login" | jq_ 'j.success')" = true ]
}
check "an existing login still works" existing_login_works
passkey_origin_kept() {
  [ -n "$OLD_RPID" ] && [ "$OLD_RPID" != undefined ] || { echo "old rpId not read"; return 1; }
  local raw now
  raw="$(api -X POST "$BASE/auth/webauthn/login/options" -H 'Content-Type: application/json' -d "{\"email\":\"$PASSKEY_EMAIL\"}")"
  now="$(printf '%s' "$raw" | jq_ 'j.data.options ? j.data.options.rpId : (j.data.rpId || j.rpId)')"
  echo "response: $raw" | cut -c1-300
  # The origin the new code derives from PUBLIC_URL alone, read from its config (the old one came from WEBAUTHN_ORIGIN)
  cat >"$NEW_SRC/backend/origin-check.js" <<'JS'
require('ts-node/register/transpile-only');
const { publicUrlConfig } = require('./src/config/publicUrl');
const c = publicUrlConfig({ PUBLIC_URL: process.argv[2] }, null);
console.log(c.rpId + ' ' + c.origin);
JS
  local cfg; cfg="$(cd "$NEW_SRC/backend" && env -i PATH="$PATH" HOME="$WORK" node origin-check.js "https://$DOMAIN" | tail -1)"
  [ "$cfg" = "$DOMAIN https://$DOMAIN" ] || { echo "config gives: $cfg"; return 1; }
  [ "$now" = "$OLD_RPID" ] && [ "$now" = "$DOMAIN" ] && [ "$(sql "$P-new-db" "SELECT count(*) FROM webauthn_credentials WHERE credential_id='made-up-credential-id'")" = 1 ] || { echo "old=$OLD_RPID new=$now"; return 1; }
}
check "PUBLIC_URL keeps the passkey origin" passkey_origin_kept
uploads_readable() {
  # Before the new container's start-up step the copied files are not readable by the app user (uid 1001): why the step matters
  docker run --rm --user 1001:1001 -v "$P-uploads:/app/uploads" alpine:3.22 sh -c 'cat /app/uploads/branding/logo.png >/dev/null' 2>/dev/null && { echo "readable before the entrypoint (copy kept the wrong setup)"; return 1; }
  # The real start-up step of the new backend image (its entrypoint up to the migrations), run as root like the image does
  sed -n '1,/Starting database migrations/p' "$NEW_SRC/backend/docker-entrypoint.sh" | sed '$d' >"$WORK/entrypoint-head.sh"
  docker run --rm -v "$P-uploads:/app/uploads" -v "$WORK/entrypoint-head.sh:/head.sh:ro" -e BACKUP_DIR=/app/backups/install alpine:3.22 \
    sh -c 'addgroup -g 1001 -S appgroup && adduser -u 1001 -S appuser -G appgroup -H -h /app && mkdir -p /app/backups && sh /head.sh' >/dev/null
  docker run --rm --user 1001:1001 -v "$P-uploads:/app/uploads" alpine:3.22 sh -c \
    'sha256sum /app/uploads/branding/logo.png && cat /app/uploads/certificates/made-up-certificate.pdf >/dev/null && echo x >/app/uploads/certificates/new.txt' | grep -q "^$LOGO_SUM"
}
check "uploads stay readable by the app user" uploads_readable

# A fingerprint of a database: data and schema. Excluded: only the agenda, whose reminder flag the start-up job claims
# by the clock (after 18:00). Nothing logs in during this check, so the login tables stay in. Fails when pg_dump fails or says nothing.
snapshot() { # name database
  docker exec "$P-new-db" pg_dump -U "$DB_USER" -d "$2" --data-only --exclude-table=agenda_events \
    >"$WORK/$1.data" 2>/dev/null || { echo "pg_dump (data) failed"; return 1; }
  docker exec "$P-new-db" pg_dump -U "$DB_USER" -d "$2" --schema-only >"$WORK/$1.schema" 2>/dev/null || { echo "pg_dump (schema) failed"; return 1; }
  for kind in data schema; do
    grep -Ev '^(--|.?.?(un)?restrict)' "$WORK/$1.$kind" >"$WORK/$1.$kind.clean"
    [ "$(wc -c <"$WORK/$1.$kind.clean")" -gt 5000 ] || { echo "the $kind snapshot is empty"; return 1; }
  done
}
same_snapshots() { # first second what
  cmp -s "$WORK/$1.data.clean" "$WORK/$2.data.clean" || { echo "data differs: $3"; diff "$WORK/$1.data.clean" "$WORK/$2.data.clean" | head -12; return 1; }
  cmp -s "$WORK/$1.schema.clean" "$WORK/$2.schema.clean" || { echo "schema differs: $3"; return 1; }
}
second_start_changes_nothing() {
  # A fresh database from the same dump, so nothing else has touched it: baseline after the migrations and before any start,
  # then the first start, then the migrations again and a second start. A write made only by the first start shows.
  stop_backend "$NEW_PID"
  local db=fresh_start
  sql "$P-new-db" "CREATE DATABASE $db" >/dev/null || { echo "create database failed"; return 1; }
  docker exec -i "$P-new-db" pg_restore -U "$DB_USER" -d "$db" --no-owner --exit-on-error <"$WORK/old.dump" || { echo "restore failed"; return 1; }
  neutralize_copy "$P-new-db" "$db" || { echo "neutralize failed"; return 1; }
  DB_NAME=$db run_script "$NEW_SRC" "$NEW_PORT" scripts/migrate.ts >"$WORK/fresh-migrate.log" 2>&1 || { tail -3 "$WORK/fresh-migrate.log"; return 1; }
  snapshot base $db || return 1
  DB_NAME=$db start_backend "$NEW_SRC" "$API_NEW" "$NEW_PORT" "$WORK/new-backend1.log" "${NEW_ENV[@]}" || { NEW_PID=$LAST_PID; echo "the first start did not come up"; tail -3 "$WORK/new-backend1.log"; return 1; }; NEW_PID=$LAST_PID
  snapshot first $db || return 1
  stop_backend "$NEW_PID"
  same_snapshots base first "the first start wrote something" || return 1
  DB_NAME=$db run_script "$NEW_SRC" "$NEW_PORT" scripts/migrate.ts >"$WORK/second-migrate.log" 2>&1 || { tail -3 "$WORK/second-migrate.log"; return 1; }
  grep -q "Running migration" "$WORK/second-migrate.log" && { echo "a migration ran again"; return 1; }
  DB_NAME=$db start_backend "$NEW_SRC" "$API_NEW" "$NEW_PORT" "$WORK/new-backend2.log" "${NEW_ENV[@]}" || { NEW_PID=$LAST_PID; echo "the second start did not come up"; tail -3 "$WORK/new-backend2.log"; return 1; }; NEW_PID=$LAST_PID
  [ "$(api "$BASE/setup/status" | jq_ 'j.data.required')" = false ] || { echo "wizard open after restart"; return 1; }
  snapshot second $db || return 1
  same_snapshots first second "the second start wrote something"
}
check "a second start changes nothing" second_start_changes_nothing
stop_backend "$NEW_PID"

# ---------------------------------------------------------------- findings of the Task 10 review (N4-N7)
say "== extra checks: what a careless switch or a bad value does"
a_plain_switch_opens_the_wizard() {
  # N4: a new empty database (what a switch without moving the data starts on) puts the wizard on the live domain
  sql "$P-new-db" "CREATE DATABASE empty_switch" >/dev/null
  local out
  DB_NAME=empty_switch run_script "$NEW_SRC" "$NEW_PORT" scripts/migrate.ts >/dev/null 2>&1 || true
  DB_NAME=empty_switch start_backend "$NEW_SRC" "$API_NEW" "$NEW_PORT" "$WORK/empty.log" "${NEW_ENV[@]}"
  local pid=$LAST_PID
  out="$(api "http://127.0.0.1:$API_NEW/api/v1/setup/status")"
  local claim; claim="$(api -X POST "http://127.0.0.1:$API_NEW/api/v1/setup/admin" -H 'Content-Type: application/json' -d '{"code":"WRONG-CODE","email":"x@church.example.test","password":"Rehearsal1pass"}' -o /dev/null -w '%{http_code}')"
  stop_backend "$pid"
  [ "$(printf '%s' "$out" | jq_ 'j.data.required')" = true ] || { echo "wizard not open on an empty database: $out"; return 1; }
  # What still protects it: the claim needs the one-time code that only the backend log shows
  case "$claim" in 4*) ;; *) echo "claim without the code answered $claim"; return 1 ;; esac
  grep -q "Cod de configurare" "$WORK/empty.log"
}
check "a switch without moving the data opens the wizard, claimable only with the log code" a_plain_switch_opens_the_wizard

refuses_bad_public_url() {
  local value out
  for value in "church.example.test" "https://church" "https://https://church.example.test" "https://church.example.test/app"; do
    out="$(cd "$NEW_SRC/backend" && env -i PATH="$PATH" HOME="$WORK" NODE_ENV=production PORT=3499 TS_NODE_TRANSPILE_ONLY=1 DB_HOST=127.0.0.1 DB_PORT=1 \
      JWT_SECRET="$JWT_SECRET" JWT_REFRESH_SECRET="$JWT_REFRESH_SECRET" PUBLIC_CERTIFICATE_VERIFICATION_SECRET="$CERT_SECRET" PUBLIC_URL="$value" \
      timeout 60 node ./node_modules/ts-node/dist/bin.js src/index.ts 2>&1)" && { echo "started with PUBLIC_URL=$value"; return 1; }
    printf '%s' "$out" | grep -q "PUBLIC_URL nu este o adresă validă" || { echo "no clear refusal for $value: $(printf '%s' "$out" | tail -2)"; return 1; }
  done
}
check "a PUBLIC_URL without a scheme or with a dotless host refuses to start" refuses_bad_public_url

saved_domain_is_ignored() {
  sql "$P-new-db" "INSERT INTO church_settings (setting_key,setting_value) VALUES ('public_domain','old-saved.example.test') ON CONFLICT (setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value"
  start_backend "$NEW_SRC" "$API_NEW" "$NEW_PORT" "$WORK/new-backend3.log" "${NEW_ENV[@]}"; NEW_PID=$LAST_PID
  local rp; rp="$(api -X POST "$BASE/auth/webauthn/login/options" -H 'Content-Type: application/json' -d "{\"email\":\"$PASSKEY_EMAIL\"}" | jq_ 'j.data.options ? j.data.options.rpId : (j.data.rpId || j.rpId)')"
  stop_backend "$NEW_PID"
  sql "$P-new-db" "DELETE FROM church_settings WHERE setting_key='public_domain'" >/dev/null
  grep -q "public_domain is saved but CADDY_ADMIN_URL is not set" "$WORK/new-backend3.log" && [ "$rp" = "$DOMAIN" ] || { echo "rpId=$rp"; return 1; }
}
check "a saved public_domain is ignored with a warning when there is no proxy admin" saved_domain_is_ignored

old_db_host_bypasses_alias() {
  # N7: DB_HOST carried over from the old env file wins over the private alias of compose.coolify.yml
  local base=(REGISTRY=r.example.test/t APP_VERSION=1.0.0 APP_DOMAIN="$DOMAIN" DB_PASSWORD=x JWT_SECRET=x JWT_REFRESH_SECRET=x EMAIL_SETTINGS_ENCRYPTION_KEY=x
    PUBLIC_CERTIFICATE_VERIFICATION_SECRET=x VAPID_PUBLIC_KEY=x VAPID_PRIVATE_KEY=x)
  local with without
  with="$(cd "$ROOT/deploy" && env -i PATH="$PATH" HOME="$HOME" "${base[@]}" DB_HOST=postgres docker compose -f compose.coolify.yml config --format json | jq_ 'j.services.backend.environment.DB_HOST')"
  without="$(cd "$ROOT/deploy" && env -i PATH="$PATH" HOME="$HOME" "${base[@]}" docker compose -f compose.coolify.yml config --format json | jq_ 'j.services.backend.environment.DB_HOST')"
  [ "$with" = postgres ] && [ "$without" = "church-db" ]
}
check "a DB_HOST carried over from the old variables replaces the private database alias" old_db_host_bypasses_alias

if [ "$FAILED" -gt 0 ]; then say "FAILED: $FAILED"; exit 1; fi
FINISHED=1
say "all checks passed"
