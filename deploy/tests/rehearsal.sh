#!/usr/bin/env bash
# End-to-end rehearsal of install, update and rollback with REAL images (linux/amd64) from a temporary local registry.
#   releases:  0.0.1 and 0.0.2 (same code), 0.0.3 (a backend that exits at startup; semver has no "-bad", so it plays that role)
#   flow:      install 0.0.1 -> wizard through the API -> members and an uploaded file -> backup -> update to 0.0.2 (data stays)
#              -> update to 0.0.3 fails: exit 2, back on 0.0.2, identical data, the pre-update copy kept (--pre-update /
#              --drop-old-pre-update are what update.sh passes to backup-run.js) -> rollback -> Docker restart of this stack
#              -> restore on a new stack -> Caddy domain command (refusal path)
# Scripts that need flock run inside a Linux container (the runner) that talks to the host Docker through its socket.
# Everything has the prefix t12reh and is removed at the end. Nothing is pruned.
# Precondition: at least 8 GB free in the Docker VM; the script refuses to start otherwise (a real build needs the room).
# Needs: docker, git, node, npm, curl, a local Postgres for the backend tests release.sh runs (REQUIRE_PG), the private term list.
# Usage: bash deploy/tests/rehearsal.sh        (KEEP=1 keeps everything for a look)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
P=t12reh
MIN_FREE_KB=$((8 * 1024 * 1024))
REG_PORT=55500
REGISTRY="localhost:$REG_PORT/$P"
HTTP1=18080; HTTPS1=18443; HTTP2=18081; HTTPS2=18444
WORK="$(mktemp -d "${TMPDIR:-/tmp}/$P.XXXXXX")"
WORK="$(cd "$WORK" && pwd -P)"
FAILED=0; FINISHED=0; STARTED_FREE_KB=0
ADMIN_EMAIL="admin@rehearsal.test"; ADMIN_PASSWORD="Rehearsal1pass"

say() { printf '%s\n' "$*" >&2; }
ok() { printf 'ok - %s\n' "$1"; }
bad() { printf 'not ok - %s\n' "$1"; [ -z "${2:-}" ] || printf '    %s\n' "$2"; FAILED=$((FAILED + 1)); }
expect() { # expect "title" actual expected
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3], got [$2]"; fi
}
free_kb() { docker run --rm alpine df -Pk / | awk 'NR==2 { print $4 }'; }

cleanup() {
  local code=$?
  [ "$code" -ne 0 ] || [ "$FINISHED" = 1 ] || { say "the rehearsal stopped before its last check"; code=1; }
  if [ "${KEEP:-}" = 1 ]; then say "kept: $WORK"; exit "$code"; fi
  set +e
  for project in $P $P-b; do
    [ -d "$WORK/$project/deploy" ] && docker compose -p "$project" down -v --remove-orphans >/dev/null 2>&1
  done
  docker rm -f "$P-registry" >/dev/null 2>&1
  # Only images with this prefix: the tags the release built or pulled, and the runner
  docker images --format '{{.Repository}}:{{.Tag}}' | grep -E "^localhost:$REG_PORT/$P/|^$P-" | xargs -r docker rmi >/dev/null 2>&1
  # Files made by root inside the runner are removed there
  docker run --rm -v "$WORK:$WORK" alpine rm -rf "$WORK/$P" "$WORK/$P-b" >/dev/null 2>&1
  rm -rf "$WORK"
  if [ "$STARTED_FREE_KB" -gt 0 ]; then
    local now; now="$(free_kb 2>/dev/null || echo 0)"
    say "free space: started with $((STARTED_FREE_KB / 1024)) MB, ends with $((now / 1024)) MB (build cache of the layers is not removed: nothing is pruned)"
  fi
  exit "$code"
}

# ---------------------------------------------------------------- preconditions (before the trap: a refusal removes nothing)
for tool in docker git node npm curl openssl; do command -v "$tool" >/dev/null || { rm -rf "$WORK"; echo "missing tool: $tool" >&2; exit 2; }; done
docker info >/dev/null 2>&1 || { rm -rf "$WORK"; echo "the Docker daemon does not answer; nothing was started" >&2; exit 2; }
STARTED_FREE_KB="$(free_kb)"
if [ "$STARTED_FREE_KB" -lt "$MIN_FREE_KB" ]; then
  rm -rf "$WORK"
  echo "refusing to start: the Docker VM has $((STARTED_FREE_KB / 1024)) MB free and the real image builds need at least $((MIN_FREE_KB / 1024)) MB." >&2
  echo "Filling the disk would harm the other containers on this machine. Free the space yourself (this script never prunes) and run it again." >&2
  exit 2
fi
for port in $REG_PORT $HTTP1 $HTTPS1 $HTTP2 $HTTPS2; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then rm -rf "$WORK"; echo "port $port is in use; nothing was started" >&2; exit 2; fi
done
[ -z "$(git -C "$ROOT" status --porcelain --untracked-files=all)" ] || { rm -rf "$WORK"; echo "commit or remove local changes first: the releases are built from HEAD" >&2; exit 2; }
trap cleanup EXIT
trap 'exit 143' TERM INT HUP

# ---------------------------------------------------------------- helpers
# The Linux runner: docker CLI + compose + bash + flock. $WORK is mounted at the same path so compose bind mounts resolve for the daemon.
build_runner() {
  printf 'FROM docker:27-cli\nRUN apk add --no-cache bash util-linux coreutils curl openssl sed gawk grep git perl tar gzip\n' >"$WORK/Runner.Dockerfile"
  docker build -q -t "$P-runner" -f "$WORK/Runner.Dockerfile" "$WORK" >/dev/null
}
# in_stack <project> <http> <https> command... : runs a command in that install's deploy folder, as root, with the test hooks
# Host network: the docker CLI in the runner logs in to the registry on localhost, as on a real server. The local registry has no auth, so any key logs in.
in_stack() {
  local project="$1" http="$2" https="$3"; shift 3
  docker run --rm -i --network host -v /var/run/docker.sock:/var/run/docker.sock -v "$WORK:$WORK" -w "$WORK/$project/deploy" \
    -e CHURCH_PROJECT="$project" -e HTTP_PORT="$http" -e HTTPS_PORT="$https" \
    -e INSTALL_SKIP_CHECKS=root,os,memory,disk,ports -e INSTALL_UID=0 -e INSTALL_HEALTH_SECONDS=240 \
    -e UPDATE_HEALTH_SECONDS=75 -e WAIT_STEP_SECONDS=3 -e REGISTRY_USER=rehearsal -e REGISTRY_KEY=rehearsal \
    "$P-runner" "$@"
}
manage() { in_stack "$P" "$HTTP1" "$HTTPS1" ./manage.sh "$@"; }
sql() { docker exec -i "$1" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAq -v ON_ERROR_STOP=1 -c "$0"' "$2"; }
db_container() { docker compose -p "$1" ps -q postgres | head -n 1; }
backend_container() { docker compose -p "$1" ps -q backend | head -n 1; }
jfield() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const v=eval("("+process.argv[1]+")")(JSON.parse(s));console.log(v)})' "$1"; }
data_fingerprint() { # members count, a hash of the member names, the hash of the uploaded file
  local db up
  db="$(sql "$(db_container "$1")" "SELECT count(*) || ':' || md5(string_agg(full_name, ',' ORDER BY id)) FROM members")"
  up="$(docker exec "$(backend_container "$1")" sh -c 'sha256sum /app/uploads/t12reh-note.txt | cut -c1-16')"
  printf '%s|%s' "$db" "$up"
}
app_version() { sed -n 's/^APP_VERSION=//p' "$WORK/$1/deploy/.env"; }
running_image() { docker inspect -f '{{.Config.Image}}' "$(backend_container "$1")"; }

# ---------------------------------------------------------------- 1. temporary registry, runner, the three releases
say "== registry on port $REG_PORT, runner image"
docker run -d --name "$P-registry" -p "127.0.0.1:$REG_PORT:5000" registry:2 >/dev/null
for _ in $(seq 1 30); do curl -fs "http://127.0.0.1:$REG_PORT/v2/" >/dev/null && break; sleep 1; done
build_runner

say "== releases (real amd64 build, scan and push through scripts/release/release.sh, in a clone with its own origin)"
git clone -q --no-hardlinks "$ROOT" "$WORK/src"
git -C "$WORK/src" clone -q --bare "$WORK/src" "$WORK/origin.git"
git -C "$WORK/src" remote set-url origin "$WORK/origin.git"
git -C "$WORK/src" config user.email rehearsal@example.test; git -C "$WORK/src" config user.name rehearsal
# A symlink is not matched by the ignore pattern "node_modules/", so release.sh would see a dirty tree
printf 'node_modules\n' >>"$WORK/src/.git/info/exclude"
# The term scan reads the target text of a symlink, and the developer's own path may hold a listed term: the clone links
# to neutral names inside $WORK, which in turn point to the real folders
mkdir "$WORK/links"
ln -s "$ROOT/backend/node_modules" "$WORK/links/backend-modules"
ln -s "$WORK/links/backend-modules" "$WORK/src/backend/node_modules"
if [ -d "$ROOT/frontend/node_modules" ]; then
  ln -s "$ROOT/frontend/node_modules" "$WORK/links/frontend-modules"
  ln -s "$WORK/links/frontend-modules" "$WORK/src/frontend/node_modules"
fi
{ cat "$WORK/src/CHANGELOG.md" 2>/dev/null || true; printf '\n'; for v in 0.0.3 0.0.2 0.0.1; do printf '## [%s] - 2026-01-01\n- rehearsal\n\n' "$v"; done; } >"$WORK/changelog.new"
mv "$WORK/changelog.new" "$WORK/src/CHANGELOG.md"
git -C "$WORK/src" add CHANGELOG.md && git -C "$WORK/src" commit -q -m "rehearsal: changelog"
release() { (cd "$WORK/src" && REGISTRY="$REGISTRY" FORBIDDEN_TERMS_FILE="${FORBIDDEN_TERMS_FILE:-$HOME/.config/chapp/forbidden-terms.txt}" bash scripts/release/release.sh --first-publish "$1") >"$WORK/release-$1.log" 2>&1 \
  || { tail -20 "$WORK/release-$1.log" >&2; cp "$WORK/release-$1.log" "${TMPDIR:-/tmp}/$P-release-$1.log"; say "full log kept: ${TMPDIR:-/tmp}/$P-release-$1.log"; return 1; }; }
release 0.0.1 && release 0.0.2 && ok "releases 0.0.1 and 0.0.2 built (amd64), scanned and pushed" || { bad "release of 0.0.1/0.0.2"; exit 1; }
# 0.0.3: the backend exits as soon as it starts (what a broken release looks like to update.sh)
{ printf 'process.exit(1);\n'; cat "$WORK/src/backend/src/index.ts"; } >"$WORK/index.ts.new" && mv "$WORK/index.ts.new" "$WORK/src/backend/src/index.ts"
git -C "$WORK/src" commit -q -am "rehearsal: backend exits at startup"
release 0.0.3 && ok "release 0.0.3 (broken backend) pushed" || { bad "release of 0.0.3"; exit 1; }
for v in 0.0.1 0.0.2 0.0.3; do
  arch="$(docker image inspect -f '{{.Architecture}}' "$REGISTRY/church-app-backend:$v")"; expect "backend $v is amd64" "$arch" amd64
done
# The clients pull: remove the local tags so that install and update really download from the registry
for v in 0.0.1 0.0.2 0.0.3; do docker rmi "$REGISTRY/church-app-backend:$v" "$REGISTRY/church-app-frontend:$v" >/dev/null; done

new_install_dir() { # project version
  mkdir -p "$WORK/$1"
  git -C "$WORK/src" archive "v$2" deploy | tar -x -C "$WORK/$1"
}

# ---------------------------------------------------------------- 2. install 0.0.1 and the wizard
say "== install 0.0.1 (Linux runner, flock, real images, real Caddy)"
new_install_dir "$P" 0.0.1
install_out="$(in_stack "$P" "$HTTP1" "$HTTPS1" ./install.sh --ip 127.0.0.1 2>&1)" || { echo "$install_out" | tail -15 >&2; bad "install"; exit 1; }
code="$(printf '%s' "$install_out" | sed -n 's/.*setup?code=\([^ ]*\).*/\1/p' | head -n 1)"
[ -n "$code" ] && ok "install finished and printed a setup code" || { bad "install printed no setup code"; exit 1; }
expect "version installed" "$(app_version "$P")" 0.0.1
APP="http://127.0.0.1:$HTTP1"
expect "the app answers through Caddy" "$(curl -s -o /dev/null -w '%{http_code}' "$APP/health")" 200
expect "frontend (real image) serves the setup page" "$(curl -s -o /dev/null -w '%{http_code}' "$APP/setup")" 200

say "== wizard through the API"
api() { curl -s -m 30 -H 'Content-Type: application/json' "$@"; }
expect "code verified" "$(api -d "{\"code\":\"$code\"}" "$APP/api/v1/setup/verify-code" | jfield 'j=>j.data.valid')" true
TOKEN="$(api -d "{\"code\":\"$code\",\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" "$APP/api/v1/setup/admin" | jfield 'j=>j.data.accessToken')"
[ -n "$TOKEN" ] && [ "$TOKEN" != undefined ] && ok "administrator created" || { bad "administrator not created"; exit 1; }
auth=(-H "Authorization: Bearer $TOKEN")
api "${auth[@]}" -d '{"key":"empty"}' "$APP/api/v1/setup/template" >/dev/null
DB1="$(db_container "$P")"
sql "$DB1" "INSERT INTO church_settings (setting_key, setting_value) VALUES ('church_name','Rehearsal Church') ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value" >/dev/null
for step in church servants documents; do api -X PUT "${auth[@]}" -d '{"state":"done"}' "$APP/api/v1/setup/steps/$step" >/dev/null; done
api -X POST "${auth[@]}" "$APP/api/v1/setup/legal-acknowledgement" >/dev/null
expect "wizard completed" "$(api -X POST "${auth[@]}" "$APP/api/v1/setup/complete" | jfield 'j=>j.data.required')" false
expect "status says the wizard is over" "$(api "$APP/api/v1/setup/status" | jfield 'j=>j.data.required')" false

say "== members and a file"
for i in 1 2 3 4 5; do
  sql "$DB1" "INSERT INTO members (first_name,last_name,full_name,birth_date,gender) VALUES ('Membru$i','Test','Membru$i Test','1980-01-0$i','M')" >/dev/null
done
docker exec "$(backend_container "$P")" sh -c 'printf "made-up upload for the rehearsal\n" > /app/uploads/t12reh-note.txt'
BEFORE="$(data_fingerprint "$P")"; say "   fingerprint: $BEFORE"

# ---------------------------------------------------------------- 3. backup, update to 0.0.2
say "== backup"
manage backup run >"$WORK/backup.out" 2>&1 && ok "backup run" || { tail -8 "$WORK/backup.out" >&2; bad "backup run"; }
expect "the backup is listed" "$(manage backup list 2>&1 | grep -c 'chapp-backup-')" 1

say "== update to 0.0.2"
manage update 0.0.2 >"$WORK/update2.out" 2>&1 && ok "update to 0.0.2 exit 0" || { tail -12 "$WORK/update2.out" >&2; bad "update to 0.0.2"; }
expect "version after update" "$(app_version "$P")" 0.0.2
expect "data after update" "$(data_fingerprint "$P")" "$BEFORE"
expect "the app is open (wizard stays closed)" "$(api "$APP/api/v1/setup/status" | jfield 'j=>j.data.required')" false

say "== update to 0.0.3 (broken backend): exit 2, back on 0.0.2, same data, pre-update copy kept"
rc=0; manage update 0.0.3 >"$WORK/update3.out" 2>&1 || rc=$?
expect "failing update exit code" "$rc" 2
expect "version after the failed update" "$(app_version "$P")" 0.0.2
img="$(running_image "$P")"; expect "running image after the failed update" "${img##*:}" 0.0.2
expect "data after the failed update" "$(data_fingerprint "$P")" "$BEFORE"
# The success of 0.0.2 dropped the older copies and kept its own; the failed run adds one and drops nothing
expect "the pre-update copies stay (the 0.0.2 run and the failed run)" "$(manage backup list 2>&1 | grep -c 'chapp-preupdate-')" 2

# ---------------------------------------------------------------- 4. rollback (to 1: the last good update 0.0.1 -> 0.0.2), Docker restart
say "== rollback to 0.0.1"
rb=0; manage rollback --yes >"$WORK/rollback.out" 2>&1 || rb=$?
if [ "$rb" -eq 0 ]; then
  expect "version after rollback" "$(app_version "$P")" 0.0.1
  expect "data after rollback" "$(data_fingerprint "$P")" "$BEFORE"
else tail -8 "$WORK/rollback.out" >&2; bad "rollback exit code" "got $rb"; fi

say "== restart of this stack's own containers (the Docker daemon itself is NOT restarted)"
docker compose -p "$P" restart >/dev/null 2>&1
for _ in $(seq 1 60); do curl -fs "$APP/health" >/dev/null && break; sleep 3; done
expect "data after the container restart" "$(data_fingerprint "$P")" "$BEFORE"
expect "Caddy and the frontend are back" "$(curl -s -o /dev/null -w '%{http_code}' "$APP/")" 200

# ---------------------------------------------------------------- 5. restore on a new stack
say "== restore on a new stack"
manage backup run >/dev/null 2>&1
ARCHIVE="$(manage backup list 2>&1 | grep -o 'chapp-backup-[0-9TZ]*-[A-Za-z0-9]*\.tar\.gz' | sort -r | head -n 1)"
[ -n "$ARCHIVE" ] || { bad "no archive to restore"; exit 1; }
mkdir -p "$WORK/archive"
docker run --rm -v "${P}_backups:/b:ro" -v "$WORK/archive:/o" alpine sh -c "cp /b/install/$ARCHIVE /o/ && chmod 644 /o/$ARCHIVE"
new_install_dir "$P-b" 0.0.1
in_stack "$P-b" "$HTTP2" "$HTTPS2" ./install.sh --ip 127.0.0.1 >/dev/null 2>&1 || { bad "install of the new stack"; exit 1; }
printf 'RESTAURARE\n' | in_stack "$P-b" "$HTTP2" "$HTTPS2" ./manage.sh restore "$WORK/archive/$ARCHIVE" >"$WORK/restore.out" 2>&1 \
  && ok "restore finished" || { tail -10 "$WORK/restore.out" >&2; bad "restore"; }
for _ in $(seq 1 40); do curl -fs "http://127.0.0.1:$HTTP2/health" >/dev/null && break; sleep 3; done
expect "data on the restored stack" "$(data_fingerprint "$P-b")" "$BEFORE"
expect "the administrator logs in on the restored stack" "$(api -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" "http://127.0.0.1:$HTTP2/api/v1/auth/login" | jfield 'j=>j.success')" true

# ---------------------------------------------------------------- 6. Caddy domain command after the lock change
say "== domain command (a local name cannot get a public certificate; the refusal path and Caddy staying up are proved)"
dr=0; in_stack "$P" "$HTTP1" "$HTTPS1" ./manage.sh domain set church.t12reh-rehearsal.example --yes >"$WORK/domain.out" 2>&1 || dr=$?
expect "domain set is refused for a name that does not resolve here" "$([ "$dr" -ne 0 ] && echo refused || echo accepted)" refused
expect "Caddy still serves after the refusal" "$(curl -s -o /dev/null -w '%{http_code}' "$APP/health")" 200
manage domain show >/dev/null 2>&1 && ok "domain show runs" || bad "domain show"

FINISHED=1
if [ "$FAILED" -ne 0 ]; then say "$FAILED check(s) failed"; exit 1; fi
say "all checks passed"
