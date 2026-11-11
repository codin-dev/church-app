#!/usr/bin/env bash
# Stands in for `docker` in install tests. State lives in $FAKE_DOCKER_STATE, every call is appended to
# $FAKE_DOCKER_LOG (arguments only, never stdin). Knobs: FAKE_REGISTRY_KEY (the only key that logs in),
# FAKE_SETUP=complete|admin|open (default open), FAKE_HEALTH (default healthy), FAKE_DAEMON_DOWN,
# FAKE_LOGIN_NETWORK (login fails like a network error), FAKE_VOLUME (the database volume exists),
# FAKE_PUBLIC_URL (what the backend reports as its address). Backups: the backup volume is $state/volume,
# the S3 bucket is $state/remote (an rclone run is recognised by its image); FAKE_BACKUP_FAIL, FAKE_RCLONE_FAIL (every rclone run; FAKE_RCLONE_LEAK puts both keys and the endpoint in its message),
# FAKE_RCLONE_FAIL_OP=copyto|lsf|deletefile (only that operation fails).
# FAKE_BACKUP_BUSY (the backup refuses because another one runs; FAKE_BACKUP_BUSY_EXIT, default 75, is its exit code for manage.sh backup), FAKE_LIST_FAIL (the archive listing fails).
# Restore: FAKE_RESTORE_FAIL (the database restore fails), FAKE_RESTORE_LIST_FAIL (pg_restore --list fails), FAKE_STAGE_FAIL, FAKE_SWAP_FAIL, FAKE_STOP_FAIL, FAKE_UP_BACKEND_FAIL,
# FAKE_DOMAIN_EXIT, FAKE_DOMAIN_OUT, FAKE_DOMAIN_SLEEP, FAKE_DOMAIN_CHECK_EXIT, FAKE_DOMAIN_CHECK_OUT, FAKE_RESTART_FAIL (the domain command), FAKE_DOMAIN (the domain the database reports). The database dump that arrives is $state/restored.dump, the uploads are $state/uploads.
# Update: FAKE_PULL_FAIL, FAKE_PULL_SLEEP, FAKE_BACKUP_SLEEP, FAKE_UNHEALTHY_FRONTEND_VERSION (same for the frontend), FAKE_ARCHIVE_SIZE, FAKE_LOCK_DEPLOY, FAKE_UNHEALTHY_VERSION (that version never gets healthy); $state/running-version is the version the backend was last started with.
# What rclone received in its environment is written to $state/rclone-env.
# Coolify bootstrap: FAKE_COOLIFY_RUNNING (the coolify container runs), FAKE_COOLIFY_USERS (users in Coolify's database, default 1).
set -u
state="${FAKE_DOCKER_STATE:?}"
mkdir -p "$state/images"
printf '%s\n' "$*" >> "${FAKE_DOCKER_LOG:?}"

case "${1:-}" in
  info) [ -z "${FAKE_DAEMON_DOWN:-}" ] || { echo "Cannot connect to the Docker daemon" >&2; exit 1; }; exit 0 ;;
  volume) [ -n "${FAKE_VOLUME:-}" ]; exit $? ;;
  login)
    key="$(cat)"
    [ -z "${FAKE_LOGIN_NETWORK:-}" ] || { echo "dial tcp: lookup registry.test: no such host" >&2; exit 1; }
    [ "$key" = "${FAKE_REGISTRY_KEY:-}" ] && exit 0
    echo "Error response from daemon: unauthorized" >&2; exit 1 ;;
  pull)
    [ -z "${FAKE_PULL_SLEEP:-}" ] || sleep "$FAKE_PULL_SLEEP"
    [ -z "${FAKE_PULL_FAIL:-}" ] || { echo "pull access denied" >&2; exit 1; }
    touch "$state/images/$(printf '%s' "${@: -1}" | tr '/:' '__')"; exit 0 ;;
  build) touch "$state/images/$(printf '%s' "$3" | tr '/:' '__')"; exit 0 ;;
  image) [ -f "$state/images/$(printf '%s' "${@: -1}" | tr '/:' '__')" ]; exit $? ;;
  run)
    if printf '%s\n' "$*" | grep -q 'rclone/rclone'; then
      [ -z "${FAKE_RCLONE_FAIL:-}" ] || { echo "Failed to copy: connection refused ${FAKE_RCLONE_LEAK:+(key $RCLONE_CONFIG_S3_SECRET_ACCESS_KEY id $RCLONE_CONFIG_S3_ACCESS_KEY_ID at $RCLONE_CONFIG_S3_ENDPOINT)}" >&2; exit 1; }
      mount=""; env_names=""
      while [ $# -gt 0 ]; do
        case "$1" in
          -e) case "$2" in *=*) ;; *) env_names="$env_names $2" ;; esac; shift 2 ;;
          -v) mount="${2%%:*}"; shift 2 ;;
          rclone/rclone:*) shift; break ;;
          *) shift ;;
        esac
      done
      for name in $env_names; do printf '%s=%s\n' "$name" "${!name}" >> "$state/rclone-env"; done
      remote() { printf '%s/remote/%s' "$state" "${1#s3:}"; }
      op="$1"; shift
      while [ "${1:-}" != "${1#--}" ]; do shift 2; done # options with a value
      [ "${FAKE_RCLONE_FAIL_OP:-}" != "$op" ] || { echo "Failed to $op: access denied" >&2; exit 1; }
      case "$op" in
        copyto)
          # A host folder is used as it is; the backups volume (a name, not a path) is $state/volume under /data/install
          case "$mount" in /*) src="$mount${1#/data}" ;; *) src="$state/volume/${1#/data/install/}" ;; esac
          mkdir -p "$(dirname "$(remote "$2")")"; cp "$src" "$(remote "$2")" ;;
        lsf) ls -1 "$(remote "$1")" 2>/dev/null || true ;;
        deletefile) rm -f "$(remote "$1")" ;;
      esac
      exit 0
    fi
    echo "PUBLIC${RANDOM}${RANDOM} PRIVATE${RANDOM}${RANDOM}"; exit 0 ;;
  inspect)
    # Coolify's own container (bootstrap tests): running only with FAKE_COOLIFY_RUNNING
    if [ "${*: -1}" = "coolify" ]; then [ -n "${FAKE_COOLIFY_RUNNING:-}" ] && echo true || echo false; exit 0; fi
    if [ -n "${FAKE_UNHEALTHY_VERSION:-}" ] && [ "$(cat "$state/running-version" 2>/dev/null)" = "$FAKE_UNHEALTHY_VERSION" ]; then echo unhealthy; exit 0; fi
    if [ -n "${FAKE_UNHEALTHY_FRONTEND_VERSION:-}" ] && [ "${*: -1}" = "id-frontend" ] && [ "$(cat "$state/running-version" 2>/dev/null)" = "$FAKE_UNHEALTHY_FRONTEND_VERSION" ]; then echo unhealthy; exit 0; fi
    echo "${FAKE_HEALTH:-healthy}"; exit 0 ;;
  compose) ;;
  # Coolify's database (bootstrap tests): FAKE_COOLIFY_USERS is the user count (default 1)
  exec) [ "${2:-}" = "coolify-db" ] && { echo "${FAKE_COOLIFY_USERS:-1}"; exit 0; }; exit 0 ;;
  *) exit 0 ;;
esac

shift
while [ $# -gt 0 ]; do
  case "$1" in
    -p|-f|--env-file|--project-directory) shift 2 ;;
    version) exit 0 ;;
    *) break ;;
  esac
done
sub="${1:-}"; shift || true
case "$sub" in
  up)
    [ -z "${FAKE_FAIL_UP:-}" ] || { echo "boom" >&2; exit 1; }
    case " $* " in *" backend "*) [ -z "${FAKE_UP_BACKEND_FAIL:-}" ] || { echo "cannot start backend" >&2; exit 1; } ;; esac
    touch "$state/up"
    # Which version the app was last started with (the caller exports APP_VERSION); FAKE_UNHEALTHY_VERSION makes that one unhealthy
    case " $* " in *" backend "*) printf '%s' "${APP_VERSION:-}" > "$state/running-version" ;; esac
    for arg in "$@"; do rm -f "$state/stopped-$arg"; done
    exit 0 ;;
  restart)
    [ -z "${FAKE_RESTART_FAIL:-}" ] || { echo "no such service" >&2; exit 1; }
    exit 0 ;;
  stop)
    [ -z "${FAKE_STOP_FAIL:-}" ] || { echo "cannot stop" >&2; exit 1; }
    for arg in "$@"; do touch "$state/stopped-$arg"; done; exit 0 ;;
  run)
    # run --rm --no-deps -T -u 1001 --entrypoint <tool> backend <arguments...>; works while the backend is stopped
    while [ "${1:-}" != "--entrypoint" ]; do shift; done
    tool="$2"; shift 3
    case "$tool" in
      node)
        cat > /dev/null # like a real container with -T: whatever is on stdin is eaten
        [ -z "${FAKE_BACKUP_SLEEP:-}" ] || sleep "$FAKE_BACKUP_SLEEP"
        [ -z "${FAKE_BACKUP_WARN:-}" ] || echo "Warning: the uploads hold a symbolic link" >&2
        [ -z "${FAKE_BACKUP_FAIL:-}" ] || { echo "Copia de siguranță a eșuat" >&2; exit 1; }
        [ -z "${FAKE_BACKUP_BUSY:-}" ] || { echo "Copia de siguranță a eșuat: O copie de siguranță este deja în curs. Așteptați să se termine și încercați din nou." >&2; exit 1; }
        mkdir -p "$state/volume"
        if [ "${2:-}" = "--drop-old-pre-update" ]; then
          for f in "$state"/volume/chapp-preupdate-*; do [ -e "$f" ] && [ "$(basename "$f")" != "$3" ] && rm -f "$f"; done
          exit 0
        fi
        prefix=chapp-backup; [ "${2:-}" != "--pre-update" ] || prefix=chapp-preupdate
        n=$(( $(cat "$state/backup-count" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$state/backup-count"
        file="$prefix-202502$(printf '%02d' $((n / 86400 + 1)))T$(printf '%02d%02d%02d' $((n / 3600 % 24)) $((n / 60 % 60)) $((n % 60)))Z-safe$n.tar.gz"
        # A real archive (database dump and manifest), so a restore from it works
        pack="$(mktemp -d)"; printf 'DUMP-OF-%s' "$file" > "$pack/database.dump"; printf '{"appVersion":"%s"}' "${APP_VERSION:-}" > "$pack/manifest.json"
        tar -czf "$state/volume/$file" -C "$pack" database.dump manifest.json; rm -rf "$pack"
        echo "$file"; exit 0 ;;
      cat) cat > /dev/null; cat "$state/volume/$(basename "$1")"; exit $? ;;
      test) [ -f "$state/volume/$(basename "$2")" ]; exit $? ;;
      sh)
        # The real stage, swap and unstage scripts run, on a scratch folder in place of /app/uploads
        script="$(printf '%s' "$2" | sed "s#/app/uploads#$state/uploads#g; s#/app/backups/install#$state/volume#g; s#/app/backups#$state#g")"
        mkdir -p "$state/uploads"
        case "$script" in
          "# stage"*) [ -z "${FAKE_STAGE_FAIL:-}" ] || { cat > /dev/null; echo "staging failed" >&2; exit 1; } ;;
          "# space"*)
            # FAKE_ARCHIVE_SIZE: size of the archive in bytes (the free space is then plenty); FAKE_LOCK_DEPLOY makes the deploy folder read-only
            [ -z "${FAKE_LOCK_DEPLOY:-}" ] || chmod a-w "$DEPLOY_DIR"
            [ -z "${FAKE_ARCHIVE_SIZE:-}" ] || { echo "$FAKE_ARCHIVE_SIZE 99999999"; exit 0; } ;;
          "# swap"*) [ -z "${FAKE_SWAP_FAIL:-}" ] || { echo "swap failed" >&2; exit 1; } ;;
          "# list"*) [ -z "${FAKE_LIST_FAIL:-}" ] || { echo "Error response from daemon: no such image" >&2; exit 1; } ;;
        esac
        exec sh -c "$script" "${@:3}" ;;
    esac
    exit 0 ;;
  ps)
    [ -f "$state/up" ] || exit 0
    wanted="${*: -1}"
    for service in postgres backend frontend caddy; do
      [ ! -f "$state/stopped-$service" ] || continue
      case "$wanted" in -q|--status|running|"") echo "id-$service" ;; "$service") echo "id-$service" ;; esac
    done
    exit 0 ;;
  exec)
    # exec -T [-u uid] backend <command...>
    shift
    [ "$1" != "-u" ] || shift 2
    service="$1"; shift
    if [ "$service" = "backend" ] && [ -f "$state/stopped-backend" ]; then echo "service backend is not running" >&2; exit 1; fi
    if [ "$service" = "postgres" ]; then
      case "$1" in
        pg_isready) exit 0 ;;
        # FAKE_PG_VERSION: the major version written in the data folder (PG_VERSION); unset, it cannot be read
        cat) [ -n "${FAKE_PG_VERSION:-}" ] || exit 1; echo "$FAKE_PG_VERSION"; exit 0 ;;
        pg_restore) [ -z "${FAKE_SLOW:-}" ] || sleep 3; [ -z "${FAKE_RESTORE_LIST_FAIL:-}" ] || { cat > /dev/null; echo "unsupported version" >&2; exit 1; }; cat > /dev/null; exit 0 ;;
        sh) [ -z "${FAKE_RESTORE_FAIL:-}" ] || { cat > /dev/null; echo "restore failed" >&2; exit 1; }; cat > "$state/restored.dump"; exit 0 ;;
        psql) printf '%s\n' "${FAKE_DOMAIN:-}"; exit 0 ;;
      esac
    fi
    if [ "$1 $2" = "node dist/scripts/backup-run.js" ]; then
      [ -z "${FAKE_BACKUP_FAIL:-}" ] || { echo "Copia de siguranță a eșuat" >&2; exit 1; }
      [ -z "${FAKE_BACKUP_BUSY:-}" ] || { echo "Copia de siguranță a eșuat: O copie de siguranță este deja în curs. Așteptați să se termine și încercați din nou." >&2; exit "${FAKE_BACKUP_BUSY_EXIT:-75}"; }
      mkdir -p "$state/volume"
      n=$(( $(cat "$state/backup-count" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$state/backup-count"
      file="chapp-backup-202501$(printf '%02d' $((n / 86400 + 1)))T$(printf '%02d%02d%02d' $((n / 3600 % 24)) $((n / 60 % 60)) $((n % 60)))Z-$RANDOM.tar.gz"
      printf 'archive %s\n' "$file" > "$state/volume/$file"
      echo "$file"; exit 0
    fi
    [ "$1" != "cat" ] || { cat "$state/volume/$(basename "$2")"; exit $?; }
    [ "$1" != "ls" ] || { ls -1 "$state/volume" 2>/dev/null; exit 0; }
    if [ "$1 $2" = "node dist/scripts/domain.js" ]; then
      # FAKE_DOMAIN_EXIT: exit code of the command; FAKE_DOMAIN_OUT: what it prints; FAKE_DOMAIN_SLEEP: seconds it takes
      # "check" (the preflight) uses FAKE_DOMAIN_CHECK_EXIT and FAKE_DOMAIN_CHECK_OUT instead
      if [ "${3:-}" = "check" ]; then
        [ -z "${FAKE_DOMAIN_CHECK_OUT:-}" ] || printf '%s\n' "$FAKE_DOMAIN_CHECK_OUT" >&2
        exit "${FAKE_DOMAIN_CHECK_EXIT:-0}"
      fi
      [ -z "${FAKE_DOMAIN_SLEEP:-}" ] || sleep "$FAKE_DOMAIN_SLEEP"
      [ -z "${FAKE_DOMAIN_OUT:-}" ] || printf '%s\n' "$FAKE_DOMAIN_OUT"
      exit "${FAKE_DOMAIN_EXIT:-0}"
    fi
    if [ "$1 $2" = "node dist/scripts/public-url.js" ]; then
      [ -n "${FAKE_PUBLIC_URL:-}" ] || exit 1
      printf 'notice printed before the marker' ; printf '\nADRESA=%s\n' "$FAKE_PUBLIC_URL"; exit 0
    fi
    if [ "$1" = "wget" ]; then
      case "${FAKE_SETUP:-open}" in
        complete) echo '{"success":true,"data":{"required":false,"adminExists":true,"steps":{}}}' ;;
        admin) echo '{"success":true,"data":{"required":true,"adminExists":true,"steps":{}}}' ;;
        *) echo '{"success":true,"data":{"required":true,"adminExists":false,"steps":{}}}' ;;
      esac
      exit 0
    fi
    echo "Cod de configurare: ABCD-EFGH-JKLM"; exit 0 ;;
esac
exit 0
