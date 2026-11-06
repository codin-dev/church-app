#!/usr/bin/env bash
# The domain of a finished install, from the server: manage.sh domain set <name> [--yes] | clear [--yes] | show | restart.
# The work is done by the backend (dist/scripts/domain.js): the same name, DNS, address and rollback checks as the
# wizard step. Here: the confirmation, the operation lock and the backend restart that makes the new address take effect.
# Without the bundled Caddy (Coolify) the command says the domain is managed there.
set -euo pipefail
DEPLOY_DIR="${DEPLOY_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
# shellcheck source=lib.sh
. "$DEPLOY_DIR/lib.sh"

usage() {
  warn "Folosire: manage.sh domain set <nume> [--yes] | domain clear [--yes] | domain show | domain restart"
}

domain_tool() { compose exec -T backend node dist/scripts/domain.js "$@" < /dev/null; }

# The domain tool runs inside the running backend: without it Docker would answer in English
require_backend_running() {
  [ -n "$(compose ps --status running -q backend 2>/dev/null || true)" ] && return 0
  die "Aplicația (serverul backend) nu rulează, deci domeniul nu poate fi citit sau schimbat acum. Nu am schimbat nimic. Porniți aplicația cu: docker compose -p $PROJECT_NAME up -d (în $DEPLOY_DIR); dacă o actualizare nu s-a terminat, rulați mai întâi manage.sh rollback."
}

EXIT_ROLLBACK_FAILED=3
HEALTH_WAIT="${DOMAIN_HEALTH_WAIT:-120}"

# Passkeys are tied to the address they were made under; a changed address makes them unusable
confirm_change() {
  [ "$ASSUME_YES" -eq 0 ] || return 0
  say "Atenție: cheile de acces (passkey) create sub adresa veche nu vor mai funcționa pe adresa nouă. Utilizatorii se pot conecta în continuare cu parola și își pot crea chei noi."
  say "Aplicația va fi repornită scurt. Scrieți \"da\" pentru a continua:"
  local answer=""
  read -r answer || true
  [ "$answer" = "da" ] || die "Operația a fost anulată. Nimic nu a fost schimbat."
}

# Ctrl-C reaches this script, not necessarily the command inside the container: the change may still finish there
on_interrupt() {
  warn ""
  warn "Operația a fost întreruptă. Schimbarea poate totuși să se termine în aplicație."
  warn "Rulați \"manage.sh domain show\" ca să vedeți starea. Dacă adresa folosită de aplicație diferă de cea din setări, rulați \"manage.sh domain restart\"."
  exit 130
}

# Restarts the backend (it reads the saved domain at start) and waits until it is healthy
restart_backend() {
  say "Repornesc aplicația ca noua adresă să fie folosită peste tot."
  if ! compose restart backend >/dev/null 2>&1; then
    warn "Domeniul a fost schimbat, dar aplicația nu a putut fi repornită. Rulați \"manage.sh domain restart\" și verificați apoi cu \"manage.sh domain show\"."
    return 1
  fi
  if ! wait_healthy "$HEALTH_WAIT"; then
    warn "Domeniul a fost schimbat, dar aplicația nu a repornit în timp. Așteptați câteva minute, apoi rulați \"manage.sh domain show\"; dacă tot nu răspunde, rulați \"manage.sh domain restart\"."
    return 1
  fi
  return 0
}

change_domain() {
  local kind="$1"; shift
  # Refusals that need no answer and no lock come first
  refuse_while_update_pending
  require_backend_running
  domain_tool check "$kind" || exit 1
  confirm_change
  acquire_lock
  # An update may have started while the question waited
  refuse_while_update_pending
  trap on_interrupt INT TERM
  local status=0
  domain_tool "$kind" "$@" || status=$?
  trap - INT TERM
  if [ "$status" -eq "$EXIT_ROLLBACK_FAILED" ]; then
    warn "Atenție: schimbarea nu s-a terminat, iar revenirea la starea anterioară a serverului web nu a reușit. Serverul poate răspunde acum pe domeniul nou sau fără HTTPS."
    warn "Rulați din nou \"manage.sh domain set <nume>\" sau \"manage.sh domain clear\", apoi verificați cu \"manage.sh domain show\"."
    exit "$EXIT_ROLLBACK_FAILED"
  elif [ "$status" -ne 0 ]; then
    die "Domeniul nu a fost schimbat (vezi mesajul de mai sus). Aplicația a rămas cum era."
  fi
  restart_backend || exit 1
  say "Gata. Verificați cu: manage.sh domain show"
}

main() {
  local action="${1:-}"
  [ "$#" -eq 0 ] || shift
  ASSUME_YES=0
  local name="" arg
  for arg in "$@"; do
    case "$arg" in
      --yes) ASSUME_YES=1 ;;
      -*) usage; exit 2 ;;
      *) [ -z "$name" ] || { usage; exit 2; }; name="$arg" ;;
    esac
  done
  load_env
  case "$action" in
    set)
      [ -n "$name" ] || { usage; exit 2; }
      change_domain set "$name" ;;
    clear)
      [ -z "$name" ] || { usage; exit 2; }
      change_domain clear ;;
    restart)
      [ -z "$name" ] || { usage; exit 2; }
      acquire_lock
      refuse_while_update_pending
      restart_backend || exit 1
      say "Aplicația a fost repornită." ;;
    show)
      [ -z "$name" ] || { usage; exit 2; }
      require_backend_running
      domain_tool show ;;
    *) usage; exit 2 ;;
  esac
}

main "$@"
