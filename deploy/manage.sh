#!/usr/bin/env bash
# Day-to-day management of this install: manage.sh <command> [arguments].
# Each command is its own small script next to this one. To add a command, put <name>.sh here and
# add one line to COMMANDS below.
set -euo pipefail
DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$DEPLOY_DIR/lib.sh"

# name|description (Romanian, shown by help)
COMMANDS=(
  "backup|Copie de siguranță: backup, backup schedule [HH:MM], backup unschedule, backup list"
  "restore|Restaurare dintr-o copie de siguranță: restore <fișier sau nume copie> [--yes]"
  "update|Actualizare cu revenire automată: update [versiune] [--allow-downgrade]"
  "rollback|Revenire la versiunea dinainte de ultima actualizare: rollback [--yes]"
  "domain|Domeniul serverului: domain set <nume> [--yes], domain clear [--yes], domain show, domain restart"
)

usage() {
  say "Folosire: manage.sh <comandă> [argumente]"
  say ""
  say "Comenzi:"
  local entry
  for entry in "${COMMANDS[@]}"; do
    printf '  %-10s %s\n' "${entry%%|*}" "${entry#*|}"
  done
}

command_name="${1:-}"
case "$command_name" in
  ""|help|-h|--help) usage; exit 0 ;;
esac
shift

for entry in "${COMMANDS[@]}"; do
  if [ "${entry%%|*}" = "$command_name" ]; then
    export DEPLOY_DIR
    exec "$DEPLOY_DIR/$command_name.sh" "$@"
  fi
done
warn "Comandă necunoscută: $command_name"
usage >&2
exit 2
