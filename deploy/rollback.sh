#!/usr/bin/env bash
# Goes back to the version before the last update, with the data copy made just before it: manage.sh rollback [--yes]
# Also finishes an update that was interrupted or whose automatic rollback failed (the state file says "running").
# Data saved after the update is lost. Exit codes: 0 done, 1 refused or nothing to do, 3 the rollback failed.
# Refused when the state file says "unchanged": the last update stopped before it touched anything.
set -euo pipefail
DEPLOY_DIR="${DEPLOY_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
# shellcheck source=update.sh
. "$DEPLOY_DIR/update.sh"

ROLLBACK_WORD="REVENIRE"

rollback_main() {
  local assume_yes=0 arg
  for arg in "$@"; do
    case "$arg" in
      --yes) assume_yes=1 ;;
      *) die "Folosire: manage.sh rollback [--yes]" ;;
    esac
  done
  command -v docker >/dev/null 2>&1 || die "Docker nu este instalat sau nu este în PATH."
  acquire_lock
  load_env
  [ -f "$STATE_FILE" ] || die "Nu există nicio actualizare de anulat."
  if [ "$(state_get STATE)" = "unchanged" ]; then
    die "Ultima actualizare (de la $(state_get FROM) la $(state_get TO)) s-a oprit înainte să fi schimbat ceva: nu a schimbat datele și nici versiunea, deci nu este nimic de anulat. Nu am schimbat nimic. Dacă aplicația nu rulează, porniți-o cu: docker compose -p $PROJECT_NAME up -d (în $DEPLOY_DIR), sau repetați actualizarea: manage.sh update"
  fi
  state_load
  [[ "$UPDATE_FROM" =~ $VERSION_PATTERN ]] || die "Fișierul $STATE_FILE nu este valid. Contactați furnizorul."
  if [ -n "$UPDATE_BACKUP" ] && ! [[ "$UPDATE_BACKUP" =~ $ARCHIVE_PATTERN ]]; then die "Fișierul $STATE_FILE nu este valid (numele copiei). Contactați furnizorul."; fi
  # The version goes first: restore starts the APP_VERSION of .env and runs its migrations on the restored data
  if ! backup_exists; then
    die "Copia $UPDATE_BACKUP făcută înainte de actualizare nu mai există pe server (sau nu pot verifica). Revenirea automată nu este posibilă și nu am schimbat nimic. Vedeți ce copii mai aveți: manage.sh backup list; apoi puneți întâi APP_VERSION=$UPDATE_FROM în .env, abia apoi rulați manage.sh restore <copie> (restaurarea pornește versiunea din .env)."
  fi
  if [ "$assume_yes" -eq 0 ]; then
    local answer=""
    warn "Revenirea la versiunea $UPDATE_FROM ÎNLOCUIEȘTE datele de acum cu cele din copia ${UPDATE_BACKUP:-"(nu există; datele rămân)"}. Tot ce s-a salvat după actualizare se pierde."
    warn "Scrieți $ROLLBACK_WORD pentru a continua:"
    read -r answer || true
    [ "$answer" = "$ROLLBACK_WORD" ] || die "Revenirea a fost anulată. Nu am schimbat nimic."
  fi
  # A kill in the middle leaves "running", so this command can simply be run again
  state_write running || die "Nu pot scrie $STATE_FILE."
  trap on_interrupt INT TERM
  if revert_to_previous; then
    trap - INT TERM
    rm -f "$STATE_FILE" "$PREV_STATE_FILE"
    say "Am revenit la versiunea $UPDATE_FROM. Aplicația rulează."
    [ -z "$UPDATE_BACKUP" ] || say "Copia $UPDATE_BACKUP rămâne pe server."
    exit 0
  fi
  trap - INT TERM
  rollback_failed
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then rollback_main "$@"; fi
