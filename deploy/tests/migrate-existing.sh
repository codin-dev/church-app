#!/usr/bin/env bash
# Rehearsal of docs/guide/ai/migrate-existing.md, on made-up data only:
#   1. old instance: the old code (OLD_REF) with its own seed, an admin, a saved email password, a passkey row, a session,
#      a push subscription, uploads in a host folder
#   2. the copies as the guide takes them: pg_dump -Fc of the old database (Postgres 17), a tar of the uploads folder
#   3. new instance from the output of deploy/coolify-compose.sh, the old secrets in the five magic variables and the old
#      VAPID pair; a first deploy on an empty database, then the guide's by-hand restore and a restart
#   4. checks: wizard closed, migrations, Postgres 17, login, the saved email password decrypts, the passkey row and its
#      RP ID, uploads, a restart that writes nothing, the start-up refusals a migration can hit
# Docker objects (all removed at the end): compose project t11mig with its volumes, container t11mig-old-db, and the image
# t11mig.local/rehearsal/church-app-backend (built from backend/ unless NEW_BACKEND_IMAGE names an image to tag).
# The old backend runs from source with ts-node. The frontend is not started.
# Usage: bash deploy/tests/migrate-existing.sh   (OLD_REF=origin/main, NEW_BACKEND_IMAGE=<image>, KEEP=1 keeps everything)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OLD_REF="${OLD_REF:-origin/main}"
P=t11mig
WORK="$(mktemp -d "${TMPDIR:-/tmp}/${P}.XXXXXX")"
OLD_SRC="$WORK/old"
DOWNLOAD="$WORK/restore-download"
REGISTRY_LOCAL="$P.local/rehearsal"
VERSION=0.0.1
IMAGE="$REGISTRY_LOCAL/church-app-backend:$VERSION"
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
OLD_PORT=55411; API_OLD=3411; API_NEW=3412

say() { printf '%s\n' "$*" >&2; }
ok() { printf 'ok - %s\n' "$1"; }
bad() { printf 'not ok - %s\n' "$1"; [ -z "${2:-}" ] || printf '    %s\n' "$2"; FAILED=$((FAILED + 1)); }
check() { # check "title" command...   (the command's output is shown only when it fails)
  local title="$1"; shift
  if "$@" >"$WORK/check.out" 2>&1; then ok "$title"; else bad "$title" "$(tail -5 "$WORK/check.out" | tr '\n' ' ')"; fi
}

# The new instance's variables, as Coolify holds them after step 5 of the guide (the old secrets in the magic variables)
COOLIFY_VARS=(SERVICE_PASSWORD_64_DBPASSWORD="$DB_PASSWORD" SERVICE_HEX_64_JWTSECRET="$JWT_SECRET"
  SERVICE_HEX_64_JWTREFRESH="$JWT_REFRESH_SECRET" SERVICE_HEX_64_EMAILKEY="$EMAIL_KEY" SERVICE_HEX_64_CERTSECRET="$CERT_SECRET"
  SERVICE_URL_FRONTEND="https://$DOMAIN")
compose_() {
  env -i PATH="$PATH" HOME="$HOME" ${DOCKER_HOST:+DOCKER_HOST="$DOCKER_HOST"} ${DOCKER_CONFIG:+DOCKER_CONFIG="$DOCKER_CONFIG"} \
    "${COOLIFY_VARS[@]}" VAPID_PUBLIC_KEY="$VAPID_PUBLIC" VAPID_PRIVATE_KEY="$VAPID_PRIVATE" \
    docker compose -p "$P" -f "$WORK/compose.yml" -f "$WORK/override.yml" "$@"
}

cleanup() {
  local code=$?
  # Reaching the end is part of the result: a script that stops early must not look like a pass
  [ "$code" -ne 0 ] || [ "$FINISHED" = 1 ] || { echo "the rehearsal stopped before its last check" >&2; code=1; }
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done
  [ "${KEEP:-}" != 1 ] || say "kept: $WORK (compose project $P, container $P-old-db, image $IMAGE)"
  if [ "${KEEP:-}" != 1 ]; then
    [ ! -f "$WORK/compose.yml" ] || compose_ down -v --remove-orphans >/dev/null 2>&1 || true
    docker rm -f "$P-old-db" >/dev/null 2>&1 || true
    docker image rm "$IMAGE" >/dev/null 2>&1 || true
    git -C "$ROOT" worktree remove --force "$OLD_SRC" >/dev/null 2>&1 || true
    rm -rf "$WORK"
  fi
  exit "$code"
}
# The ports are checked before the cleanup trap exists: a refused start must not remove the objects of a run that is already going
for port in $OLD_PORT $API_OLD $API_NEW; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then rm -rf "$WORK"; echo "port $port is already in use; nothing was started" >&2; exit 2; fi
done
VAPID_PUBLIC=""; VAPID_PRIVATE=""
trap cleanup EXIT
trap 'exit 143' TERM INT HUP

jq_() { node -e 'const j=JSON.parse(require("fs").readFileSync(0,"utf8"));const v=(function(){return eval(process.argv[1])})();console.log(typeof v==="object"?JSON.stringify(v):v)' "$1"; }
sql() { docker exec -i "$1" psql -U "$DB_USER" -d "$DB_NAME" -tAq -v ON_ERROR_STOP=1 -c "$2"; }
api() { curl -s -m 20 "$@"; }
rp_id_of() { api -X POST "$1/auth/webauthn/login/options" -H 'Content-Type: application/json' -d "{\"email\":\"$PASSKEY_EMAIL\"}" | jq_ 'j.data.options ? j.data.options.rpId : (j.data.rpId || j.rpId)'; }
wait_up() { # port [seconds]
  for _ in $(seq 1 "${2:-180}"); do api -o /dev/null "http://127.0.0.1:$1/health" && return 0; sleep 1; done
  return 1
}

# The old backend from source: $1 source dir, $2 port, $3 db port, $4 log, then VAR=value pairs
start_old_backend() {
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
# Coolify's Restart button: the same container, stopped and started
restart_backend() { compose_ restart backend >/dev/null || return 1; wait_up "$API_NEW"; }
stop_old_backend() { kill "$1" 2>/dev/null || true; wait "$1" 2>/dev/null || true; }

# ---------------------------------------------------------------- 1. old instance
say "== old code from $OLD_REF"
git -C "$ROOT" worktree add --detach "$OLD_SRC" "$OLD_REF" >/dev/null 2>&1
ln -s "$ROOT/backend/node_modules" "$OLD_SRC/backend/node_modules"
mkdir -p "$WORK/uploads-run"
read -r VAPID_PUBLIC VAPID_PRIVATE < <(cd "$ROOT/backend" && node -e 'const k=require("web-push").generateVAPIDKeys();console.log(k.publicKey,k.privateKey)')

say "== old instance: seed, admin, saved email password, passkey, session, uploads"
docker run -d --name "$P-old-db" -e POSTGRES_USER="$DB_USER" -e POSTGRES_PASSWORD="$DB_PASSWORD" -e POSTGRES_DB="$DB_NAME" \
  -p "127.0.0.1:$OLD_PORT:5432" postgres:17-alpine >/dev/null
for _ in $(seq 1 60); do docker exec "$P-old-db" pg_isready -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1 && break; sleep 1; done
sleep 1
( cd "$OLD_SRC/backend" && env -i PATH="$PATH" HOME="$WORK" NODE_ENV=development ALLOW_DB_RESET=local TS_NODE_TRANSPILE_ONLY=1 \
    DB_HOST=127.0.0.1 DB_PORT="$OLD_PORT" DB_USER="$DB_USER" DB_NAME="$DB_NAME" DB_PASSWORD="$DB_PASSWORD" \
    node ./node_modules/ts-node/dist/bin.js seeds/reset.ts ) >"$WORK/old-seed.log" 2>&1 || { tail -15 "$WORK/old-seed.log" >&2; exit 1; }
# The seed has its own password: the rehearsal sets a throwaway one so that nothing of the seed is repeated here
PASSWORD_HASH="$(cd "$ROOT/backend" && node -e 'require("bcrypt").hash(process.argv[1],10).then(console.log)' "$ADMIN_PASSWORD")"
sql "$P-old-db" "UPDATE users SET password='$PASSWORD_HASH'"
OLD_APPLIED="$(sql "$P-old-db" "SELECT count(*) FROM pgmigrations")"
OLD_MEMBERS="$(sql "$P-old-db" "SELECT count(*) FROM members")"
[ "$OLD_MEMBERS" -gt 10 ] || { echo "the old seed made too little: $OLD_MEMBERS members" >&2; exit 1; }
sql "$P-old-db" "INSERT INTO push_subscriptions (user_id,endpoint,p256dh,auth) SELECT id,'https://push.example.test/made-up','k','a' FROM users WHERE email='$PASSKEY_EMAIL'"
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
sql "$P-old-db" "INSERT INTO webauthn_credentials (user_id,credential_id,public_key,counter,device_name)
  SELECT id,'made-up-credential-id',decode('00','hex'),0,'Rehearsal key' FROM users WHERE email='$PASSKEY_EMAIL'"
# The old way of setting the passkey origin: variables of the old Backend application
start_old_backend "$OLD_SRC" "$API_OLD" "$OLD_PORT" "$WORK/old-backend.log" \
  WEBAUTHN_RP_ID="$DOMAIN" WEBAUTHN_ORIGIN="https://$DOMAIN" FRONTEND_URL="https://$DOMAIN" || { cat "$WORK/old-backend.log" >&2; exit 1; }
OLD_PID=$LAST_PID
LOGIN="$(api -X POST "http://127.0.0.1:$API_OLD/api/v1/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}")"
printf '%s' "$LOGIN" | grep -q '"accessToken"' || { echo "old login answered: $LOGIN" | cut -c1-300 >&2; exit 1; }
OLD_ACCESS="$(printf '%s' "$LOGIN" | jq_ 'j.data.accessToken || j.data.tokens.accessToken')"
OLD_REFRESH="$(printf '%s' "$LOGIN" | jq_ 'j.data.refreshToken || j.data.tokens.refreshToken')"
OLD_RPID="$(rp_id_of "http://127.0.0.1:$API_OLD/api/v1")"
# Step 3 of the guide: the old applications are stopped before the copies are taken
stop_old_backend "$OLD_PID"

# Uploads as the old layout has them: a host folder, files private to whoever wrote them
mkdir -p "$WORK/bind-uploads/branding" "$WORK/bind-uploads/certificates"
head -c 4096 /dev/urandom >"$WORK/bind-uploads/branding/logo.png"
head -c 2048 /dev/urandom >"$WORK/bind-uploads/certificates/made-up-certificate.pdf"
chmod 600 "$WORK"/bind-uploads/*/*
LOGO_SUM="$(shasum -a 256 "$WORK/bind-uploads/branding/logo.png" | cut -d' ' -f1)"

# ---------------------------------------------------------------- 2. the copies (guide step 3)
say "== copies: pg_dump of the old database, tar of the uploads folder"
mkdir -p "$DOWNLOAD"; chmod 700 "$DOWNLOAD"
docker exec "$P-old-db" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' >"$DOWNLOAD/database.dump"
# Made on Linux, as on the server (a macOS tar would add its own metadata files)
docker run --rm -v "$WORK/bind-uploads:/from:ro" -v "$DOWNLOAD:/to" alpine:3.22 tar -czf /to/uploads.tar.gz -C /from .
docker exec -i "$P-old-db" pg_restore --list <"$DOWNLOAD/database.dump" >/dev/null || { echo "the dump does not read back" >&2; exit 1; }

# ---------------------------------------------------------------- 3. new instance (guide steps 4 to 6)
say "== new instance from coolify-compose.sh"
printf 'REGISTRY=%s\nAPP_VERSION=%s\n' "$REGISTRY_LOCAL" "$VERSION" >"$WORK/release.env"
RELEASE_ENV_FILE="$WORK/release.env" bash "$ROOT/deploy/coolify-compose.sh" >"$WORK/compose.yml"
if ! grep -q "image: postgres:17-alpine" "$WORK/compose.yml" || ! grep -q "image: $IMAGE" "$WORK/compose.yml"; then
  echo "the printed compose file is not the expected one" >&2; exit 1
fi
# Only for the rehearsal: the backend's port on this machine, where Coolify's proxy would route the domain
printf 'services:\n  backend:\n    ports:\n      - "127.0.0.1:%s:3000"\n' "$API_NEW" >"$WORK/override.yml"
if [ -n "${NEW_BACKEND_IMAGE:-}" ]; then
  docker tag "$NEW_BACKEND_IMAGE" "$IMAGE"
else
  say "   building the backend image (a few minutes)"
  docker build -q --build-arg APP_VERSION="$VERSION" -t "$IMAGE" "$ROOT/backend" >"$WORK/build.log" 2>&1 || { tail -20 "$WORK/build.log" >&2; exit 1; }
fi

say "== first deploy, on an empty database"
compose_ up -d backend >"$WORK/up.log" 2>&1 || { cat "$WORK/up.log" >&2; exit 1; }
wait_up "$API_NEW" || { compose_ logs backend | tail -30 >&2; exit 1; }
API="$(compose_ ps -q backend)"; PG="$(compose_ ps -q postgres)"
BASE="http://127.0.0.1:$API_NEW/api/v1"
first_deploy_is_empty_and_guarded() {
  [ "$(api "$BASE/setup/status" | jq_ 'j.data.required')" = true ] || { echo "the wizard is not open on the empty database"; return 1; }
  # What protects the window until the restore: the claim needs the one-time code that only the backend log shows
  local claim; claim="$(api -X POST "$BASE/setup/admin" -H 'Content-Type: application/json' -o /dev/null -w '%{http_code}' \
    -d '{"code":"WRONG-CODE","email":"x@church.example.test","password":"Rehearsal1pass"}')"
  case "$claim" in 4*) ;; *) echo "claim without the code answered $claim"; return 1 ;; esac
  docker logs "$API" 2>&1 | grep -q "Cod de configurare" && docker logs "$API" 2>&1 | grep -q "Web push keys ready (source: env)"
}
check "the first deploy opens the wizard only behind the log code, with the old push keys" first_deploy_is_empty_and_guarded

say "== by-hand restore (docs/guide/ai/backup-restore.md, Coolify: putting a copy back by hand)"
docker exec -i "$PG" pg_restore --list <"$DOWNLOAD/database.dump" >/dev/null
docker stop "$API" >/dev/null
# shellcheck disable=SC2016 # expanded by the shell inside the postgres container, as in the guide
docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$PG" sh -c 'set -e
sql="$({ printf "%s\n" "DROP SCHEMA IF EXISTS public CASCADE;" "CREATE SCHEMA public AUTHORIZATION pg_database_owner;" "GRANT USAGE ON SCHEMA public TO PUBLIC;"; pg_restore --clean --if-exists --no-owner -f -; })"
printf "%s\n" "$sql" | psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1 --single-transaction > /dev/null' <"$DOWNLOAD/database.dump"
# shellcheck disable=SC2016 # expanded inside the alpine container, as in the guide
docker run --rm -v "${P}_uploads:/uploads" -v "$DOWNLOAD:/from:ro" alpine:3.22 sh -c 'set -e; d=/uploads/.before-restore-$(date +%s); mkdir "$d"
for e in /uploads/* /uploads/.[!.]*; do [ -e "$e" ] || continue; case "$e" in /uploads/.before-restore*) continue ;; esac; mv "$e" "$d"/; done
tar -xzf /from/uploads.tar.gz -C /uploads'
# Before the restart the extracted files keep the old owner and mode 600: the app user cannot read them (unless this machine's user is uid 1001)
if [ "$(id -u)" != 1001 ] && docker run --rm --user 1001:1001 -v "${P}_uploads:/u" alpine:3.22 cat /u/branding/logo.png >/dev/null 2>&1; then
  bad "the extracted uploads are private before the restart" "readable by uid 1001 already: the restart's ownership step is not proved"
fi
compose_ start backend >/dev/null
wait_up "$API_NEW" || { docker logs "$API" 2>&1 | tail -30 >&2; exit 1; }

# ---------------------------------------------------------------- 4. checks (guide step 7)
say "== checks"
restart_ran_migrations_without_a_code() {
  [ "$(docker logs "$API" 2>&1 | grep -c "Migrations completed successfully")" -ge 2 ] || { echo "no migrations at the restart"; return 1; }
  [ "$(docker logs "$API" 2>&1 | grep -c "Cod de configurare")" = 1 ] || { echo "a setup code was printed with an admin present"; return 1; }
  [ "$(api "$BASE/setup/status" | jq_ 'j.data.required')" = false ] && [ "$(api "$BASE/setup/status" | jq_ 'j.data.adminExists')" = true ]
}
check "after the restore the wizard is closed and no setup code is printed" restart_ran_migrations_without_a_code
all_migrations_apply() {
  local missing
  missing="$(comm -23 <(for f in "$ROOT"/backend/migrations/*; do basename "$f"; done | sed -E 's/\.(sql|js)$//' | grep -v '^seed$' | sort) \
    <(sql "$PG" "SELECT regexp_replace(name,'\.(sql|js)$','') FROM pgmigrations" | sort) | grep -v '^1735779000000_' || true)"
  [ -z "$missing" ] || { echo "not applied: $missing"; return 1; }
  [ "$(sql "$PG" "SELECT count(*) FROM members")" = "$OLD_MEMBERS" ] || { echo "members changed"; return 1; }
  [ "$(sql "$PG" "SELECT count(*) FROM registration_requests WHERE commitments_accepted_at IS NOT NULL AND commitments_text IS NULL")" = 0 ] || { echo "a request has no commitments snapshot"; return 1; }
  [ "$(sql "$PG" "SELECT count(DISTINCT m.church_position) FROM members m WHERE btrim(coalesce(m.church_position,'')) <> '' AND NOT EXISTS (SELECT 1 FROM servant_types t WHERE t.name = m.church_position)")" = 0 ] || { echo "a position has no servant type"; return 1; }
  [ "$(sql "$PG" "SELECT count(*) FROM pgmigrations")" -gt "$OLD_APPLIED" ] &&
    [ "$(sql "$PG" "SELECT count(*) FROM (SELECT name FROM pgmigrations GROUP BY name HAVING count(*)>1) d")" = 0 ]
}
check "all migrations apply on the old history" all_migrations_apply
check "the new database runs Postgres 17" sh -c "docker exec '$PG' psql -U '$DB_USER' -d '$DB_NAME' -tAc 'SHOW server_version' | grep -q '^17\.'"
DECRYPT='const { EmailSettingsService } = require("./dist/src/services/EmailSettingsService");
new EmailSettingsService().getSettings().then(s => { console.log(s.appPassword); process.exit(0); }, e => { console.error(e.message); process.exit(1); });'
email_password_decrypts() {
  local got
  # Inside the new container: the key is the one Coolify passes from SERVICE_HEX_64_EMAILKEY
  got="$(docker exec "$API" su-exec appuser node -e "$DECRYPT" | tail -1)"
  [ "$got" = "$EMAIL_APP_PASSWORD" ] || { echo "got: $(printf %s "$got" | tail -c 120)"; return 1; }
  docker exec -e EMAIL_SETTINGS_ENCRYPTION_KEY="$(rand 32)" "$API" su-exec appuser node -e "$DECRYPT" >/dev/null 2>&1 && { echo "a different key also decrypts"; return 1; }
  return 0
}
check "the saved email password decrypts with the key from the magic variable" email_password_decrypts
existing_login_works() {
  [ "$(api -o /dev/null -w '%{http_code}' "$BASE/auth/me" -H "Authorization: Bearer $OLD_ACCESS")" = 200 ] || { echo "old access token refused"; return 1; }
  local refreshed login
  refreshed="$(api -X POST "$BASE/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$OLD_REFRESH\"}")"
  [ "$(printf '%s' "$refreshed" | jq_ 'j.success')" = true ] || { echo "old refresh token refused: $refreshed"; return 1; }
  login="$(api -X POST "$BASE/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}")"
  [ "$(printf '%s' "$login" | jq_ 'j.success')" = true ]
}
check "an existing login and session still work" existing_login_works
passkey_kept() {
  [ -n "$OLD_RPID" ] && [ "$OLD_RPID" != undefined ] || { echo "old rpId not read"; return 1; }
  local now; now="$(rp_id_of "$BASE")"
  # No WEBAUTHN_RP_ID in the new variables (guide step 2: same name): the RP ID comes from the Frontend's domain
  [ "$now" = "$OLD_RPID" ] && [ "$now" = "$DOMAIN" ] || { echo "old=$OLD_RPID new=$now"; return 1; }
  [ "$(sql "$PG" "SELECT count(*) FROM webauthn_credentials WHERE credential_id='made-up-credential-id'")" = 1 ] &&
    [ "$(sql "$PG" "SELECT count(*) FROM push_subscriptions")" = 1 ]
}
check "the passkey row, its RP ID and the push subscription are kept" passkey_kept
uploads_readable() {
  docker exec -u 1001:1001 "$API" sh -c 'sha256sum /app/uploads/branding/logo.png && cat /app/uploads/certificates/made-up-certificate.pdf >/dev/null && echo x >/app/uploads/certificates/new.txt' | grep -q "^$LOGO_SUM"
}
check "uploads are readable and writable by the app user after the restart" uploads_readable

# A fingerprint of the database: data and schema, without the agenda (its reminder flag is claimed by the clock)
snapshot() {
  docker exec "$PG" pg_dump -U "$DB_USER" -d "$DB_NAME" --data-only --exclude-table=agenda_events >"$WORK/$1.data" 2>/dev/null || { echo "pg_dump (data) failed"; return 1; }
  docker exec "$PG" pg_dump -U "$DB_USER" -d "$DB_NAME" --schema-only >"$WORK/$1.schema" 2>/dev/null || { echo "pg_dump (schema) failed"; return 1; }
  for kind in data schema; do
    grep -Ev '^(--|.?.?(un)?restrict)' "$WORK/$1.$kind" >"$WORK/$1.$kind.clean"
    [ "$(wc -c <"$WORK/$1.$kind.clean")" -gt 5000 ] || { echo "the $kind snapshot is empty"; return 1; }
  done
}
a_restart_writes_nothing() {
  snapshot before || return 1
  restart_backend || { echo "no answer after the restart"; return 1; }
  snapshot after || return 1
  cmp -s "$WORK/before.data.clean" "$WORK/after.data.clean" || { echo "data differs"; diff "$WORK/before.data.clean" "$WORK/after.data.clean" | head -12; return 1; }
  cmp -s "$WORK/before.schema.clean" "$WORK/after.schema.clean" || { echo "schema differs"; return 1; }
}
check "a restart (Coolify's Restart) writes nothing" a_restart_writes_nothing
saved_domain_is_ignored() {
  sql "$PG" "INSERT INTO church_settings (setting_key,setting_value) VALUES ('public_domain','old-saved.example.test') ON CONFLICT (setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value" >/dev/null
  restart_backend || { echo "no answer after the restart"; return 1; }
  local rp; rp="$(rp_id_of "$BASE")"
  sql "$PG" "DELETE FROM church_settings WHERE setting_key='public_domain'" >/dev/null
  docker logs "$API" 2>&1 | grep -q "public_domain is saved but CADDY_ADMIN_URL is not set" && [ "$rp" = "$DOMAIN" ] || { echo "rpId=$rp"; return 1; }
}
check "a public_domain saved by an older install is ignored with a warning" saved_domain_is_ignored

refusal_of() { # expected message, then VAR=value pairs: the new image started with them must stop with the message
  local expected="$1" out pair args=(); shift
  for pair in "$@"; do args+=(-e "$pair"); done
  # Every variable env.ts requires at load in production, so the start reaches the check under test
  out="$(docker run --rm -e NODE_ENV=production -e JWT_SECRET="$JWT_SECRET" -e JWT_REFRESH_SECRET="$JWT_REFRESH_SECRET" \
    -e PUBLIC_CERTIFICATE_VERIFICATION_SECRET="$CERT_SECRET" "${args[@]}" --entrypoint node "$IMAGE" dist/src/index.js 2>&1)" && { echo "started with $*"; return 1; }
  printf '%s' "$out" | grep -qF "$expected" || { echo "no clear refusal for $*: $(printf '%s' "$out" | tail -2)"; return 1; }
}
start_up_refusals() {
  refusal_of "EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale." \
    EMAIL_SETTINGS_ENCRYPTION_KEY="'$EMAIL_KEY'" PUBLIC_URL="https://$DOMAIN" || return 1
  refusal_of "Adresa site-ului primită de la Coolify are port" \
    EMAIL_SETTINGS_ENCRYPTION_KEY="$EMAIL_KEY" DEPLOY_PLATFORM=coolify PUBLIC_URL="https://$DOMAIN:8443"
}
check "an email key pasted with its quotes, or a port in the domain, stops the start with the guide's message" start_up_refusals

if [ "$FAILED" -gt 0 ]; then say "FAILED: $FAILED"; exit 1; fi
FINISHED=1
say "all checks passed"
