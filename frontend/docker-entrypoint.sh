#!/bin/sh
# Starts the frontend with only the variables it needs.
# A Coolify "Docker Compose" service injects every variable of the service into every
# container, so without this the frontend process would see DB_PASSWORD, JWT_SECRET, etc.
#
# Kept: the fixed list below, plus every NEXT_PUBLIC_* name.
# Names the Next.js server reads at runtime (found by grepping process.env in frontend/src
# and next.config.js; NEXT_PUBLIC_* is inlined at build time):
#   INTERNAL_API_URL  frontend/src/middleware.ts (proxy target for /api/v1)
#   NODE_ENV, PORT, HOSTNAME  read by `next start`
#   APP_VERSION       set in the image, shown by the app
#   TZ, NODE_OPTIONS  process-wide settings the operator may set
set -eu

if [ "$#" -eq 0 ]; then
  echo "usage: docker-entrypoint.sh <command...>" >&2
  exit 64
fi

public=$(env | sed -n 's/^\(NEXT_PUBLIC_[A-Za-z0-9_]*\)=.*/\1/p')
# dumb-init is started inside the cleaned environment too, so no process of the container
# (not even PID 1) keeps the full one. DUMB_INIT lets the test point at a stand-in.
set -- "${DUMB_INIT:-/usr/bin/dumb-init}" -- "$@"
count=$#

# Append NAME=value for each kept, set variable after `dumb-init -- command`, then rotate
# that to the end: the result is `NAME=value... dumb-init -- command args...` for `env -i`.
for name in PATH HOME NODE_ENV PORT HOSTNAME INTERNAL_API_URL APP_VERSION TZ NODE_OPTIONS $public; do
  if eval "[ \"\${$name+set}\" = set ]"; then
    eval "value=\${$name}"
    set -- "$@" "$name=$value"
  fi
done
while [ "$count" -gt 0 ]; do
  set -- "$@" "$1"
  shift
  count=$((count - 1))
done

exec env -i "$@"
