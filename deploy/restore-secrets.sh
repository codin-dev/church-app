#!/usr/bin/env bash
# Secrets part of restore.sh: reads the archive's secrets.env as data and merges it into .env. Source it, do not run it.
# Uses SECRET_NAMES, EXTRACT_DIR, WORK_DIR, SECRETS_PLAN and DEPLOY_DIR from restore.sh.

# --- secrets -> .env -----------------------------------------------------------------------------

# Reads a value as written by backupSecrets.ts: bare, or in single quotes where \' stands for a quote. Sets PARSED.
parse_secret_value() {
  local raw="$1"
  if [[ "$raw" =~ ^[A-Za-z0-9_@%+=:,./-]*$ ]]; then PARSED="$raw"; return 0; fi
  [ "${#raw}" -ge 2 ] && [ "${raw:0:1}" = "'" ] && [ "${raw: -1}" = "'" ] || return 1
  local body="${raw:1:${#raw}-2}" out="" c i=0 n
  n=${#body}
  while [ "$i" -lt "$n" ]; do
    c="${body:$i:1}"
    if [ "$c" = "\\" ] && [ "${body:$((i + 1)):1}" = "'" ]; then out+="'"; i=$((i + 2)); continue; fi
    [ "$c" != "'" ] || return 1
    out+="$c"; i=$((i + 1))
  done
  PARSED="$out"
}

# The text to put after NAME= so that load_env and Compose read the same value. Sets REPR; 1 when there is none.
env_representation() {
  local value="$1"
  [[ "$value" != *$'\n'* && "$value" != *$'\r'* ]] || return 1
  if [[ "$value" =~ ^[A-Za-z0-9_@%+=:,./-]*$ ]]; then REPR="$value"; return 0; fi
  # Compose reads a backslash before the closing quote as an escape and fails, so a value ending in one has no form
  if [[ "$value" != *"'"* && "$value" != *'\' ]]; then REPR="'$value'"; return 0; fi
  # A single quote cannot be inside single quotes; double quotes work for both readers only when nothing in them is special
  if [[ "$value" != *'"'* && "$value" != *'$'* && "$value" != *'\'* ]]; then REPR="\"$value\""; return 0; fi
  return 1
}

# Turns the archive's secrets.env into $SECRETS_PLAN: one NAME=representation line per setting to put in .env.
# Refuses (before anything is stopped) when a value cannot be written so that both readers agree.
plan_secrets() {
  SECRETS_PLAN=""
  [ -f "$EXTRACT_DIR/secrets.env" ] || { warn "Atenție: copia nu conține secrete. Cheile din .env rămân neschimbate; parolele salvate (de exemplu cea de email) se pot citi doar dacă cheia este aceeași."; return 0; }
  SECRETS_PLAN="$WORK_DIR/secrets.plan"
  : > "$SECRETS_PLAN"
  local line key raw
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && [ "$key" != "$line" ] || die "Fișierul de secrete din copie nu poate fi citit (rând neînțeles). Nu am schimbat nimic."
    case "$key" in DB_*) continue ;; esac
    if [[ "$SECRET_NAMES" != *" $key "* && "$key" != JWT_* && "$key" != VAPID_* ]]; then
      warn "Atenție: setarea $key din copie nu este un secret cunoscut și este ignorată."
      continue
    fi
    raw="${line#*=}"
    parse_secret_value "$raw" || die "Valoarea setării $key din copie nu poate fi citită. Nu am schimbat nimic."
    env_representation "$PARSED" || die "Valoarea setării $key conține caractere care nu pot fi scrise în .env fără risc de erori. Nu am schimbat nimic; contactați suportul."
    printf '%s=%s\n' "$key" "$REPR" >> "$SECRETS_PLAN"
  done < "$EXTRACT_DIR/secrets.env"
  [ -s "$SECRETS_PLAN" ] || SECRETS_PLAN=""
}

# Keeps the old .env as .env.before-restore (mode 600) and replaces the settings from the plan; other lines stay as they are
apply_secrets() {
  [ -n "$SECRETS_PLAN" ] || return 0
  local env="$DEPLOY_DIR/.env" temp line key planned seen=" "
  (umask 077 && cp "$env" "$env.before-restore") || return 1
  chmod 600 "$env.before-restore" || return 1
  temp="$(umask 077 && mktemp "$env.XXXXXX")" || return 1
  while IFS= read -r line || [ -n "$line" ]; do
    key="${line%%=*}"
    if [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && planned="$(grep -m 1 "^$key=" "$SECRETS_PLAN")"; then
      # Replaced once; a repeated line for the same setting is dropped
      [[ "$seen" == *" $key "* ]] || printf '%s\n' "$planned" >> "$temp" || return 1
      seen+="$key "
    else
      printf '%s\n' "$line" >> "$temp" || return 1
    fi
  done < "$env"
  while IFS= read -r planned; do
    key="${planned%%=*}"
    [[ "$seen" == *" $key "* ]] || printf '%s\n' "$planned" >> "$temp" || return 1
  done < "$SECRETS_PLAN"
  chmod 600 "$temp" && mv "$temp" "$env"
}

