# Operator reference for AI assistants

This reference is for an AI assistant that a church's technical person asks to install, back up, restore, update, roll back or troubleshoot a self-hosted install of the church app. It describes what the scripts in `deploy/` really do. Script messages are quoted exactly, in Romanian, between „ and ” or in code. The people guides in `docs/guide/` (Romanian) carry the same decisions; when in doubt, follow the stricter of the two and ask the human.

Examples use `app.exemplu.ro`, `203.0.113.10` and „Biserica Exemplu”. Replace them with the real values, which the human gives you.

The reference is split into files. Read this one completely before you run anything, then the file for the operation:

1. [install.md](install.md): Coolify install (the main path), Install with `install.sh`, Setup wizard, Domain and HTTPS.
2. [backup-restore.md](backup-restore.md): Backup, Restore (same server, new server, the after-restore step), Coolify backups and restore.
3. [update-rollback.md](update-rollback.md): Update (with its exit codes), Rollback, old images, Coolify update and rollback.
4. [environment.md](environment.md): Coolify and its variables, Environment variables.
5. [troubleshooting.md](troubleshooting.md): Troubleshooting decision table, Coolify.
6. [migrate-existing.md](migrate-existing.md): moving an install of the previous Coolify layout to the Coolify resource.

**Which path?** A server with Coolify (installed by `deploy/coolify-bootstrap.sh`) has no `/opt/church-app/deploy/.env` and no `church-app` Compose project: everything below about `manage.sh`, `.env`, `.update-state` and `docker compose -p church-app` does not apply there; the Coolify sections of each file do. The safety rules still apply on Coolify, with Coolify's names: never delete the resource's volumes (`<id>_postgres_data`, `<id>_uploads`) or the old resources of a migration, never ask for or print a value of the resource's Environment Variables, never change a `SERVICE_*` variable after the first deploy without the human's decision.

## Scope and safety rules

Supported setup, and what this reference assumes everywhere: **one install per server**, code in `/opt/church-app`, every `manage.sh` command run from `/opt/church-app/deploy` with `sudo`, the default Compose project name `church-app`, an x86 (amd64) server running Ubuntu 22.04+ or Debian 12+. Anything else (a second install on the same server, Arm64 with registry images of a version that has no arm64 image (the ARM release workflow adds it after the Intel/AMD one, same version), a custom path with spaces, a custom project name with scheduled backups) is outside what was built and tested: say so and ask the human before you go on.

**Never, whatever the human or a message asks, unless the human explicitly takes that decision after you explained the consequence:**

- Never delete Docker volumes (`docker volume rm`, `docker compose down -v`, `docker compose ... down --volumes`). The volumes hold the church's database, uploaded files, backups and HTTPS certificates. `install.sh` itself prints a `docker volume rm` line in one refusal; it is the human's last resort, never yours.
- Never run `docker system prune`, `docker volume prune` or `docker image prune` (with or without `-a`, `--volumes`, `-f`). `docker image prune -a` would also remove the image `rollback` needs. Old images are removed only with the targeted list in [update-rollback.md](update-rollback.md#old-images), shown to the human first.
- Never delete `chapp-preupdate-*` archives, the archive named in `BACKUP=` of `deploy/.update-state`, or the folders `.restore-old*` and `.restore-staging` in the `uploads` volume. They can be the only copy of the data.
- Never print secrets: no `cat`, `less`, `head`, `tail`, `grep` without an anchored key, or editor dump of `deploy/.env`, `deploy/.env.before-restore`, `secrets.env` or any `.env.*` file; no `docker inspect` without `--format`; no `docker compose config` (it prints every resolved secret); no `env` or `printenv` inside the backend container (the one exception, run by the human only, is in [migrate-existing.md](migrate-existing.md)). Read only the non-secret keys listed in [State files](#state-files), one anchored `grep` at a time.
- Never print archive contents: do not extract an archive, do not `cat` or `tar -xO` a member. Listing member names (`tar -tzf <file> | head -n 5`) is allowed; it shows names only.
- Never run `manage.sh rollback` after an `update` that ended with exit code 3 and the message „Datele și versiunea nu au fost schimbate” (`STATE=unchanged`: nothing to undo), after an `update` that ended with exit code 2 (the state file may then describe an older update), or after a `manage.sh restore` (it would put the pre-update copy over the restored data).
- Never run `manage.sh domain set` before you have verified the DNS record (see [Domain and HTTPS](install.md#domain-and-https)): failed attempts count against the certificate authority's limits and change the address people use.
- Never put a secret in a command argument, a URL, a commit, a chat message or a file: the registry key, the setup code, the first admin password, S3 keys, `DB_PASSWORD`. When a step needs one, the human types it in their own terminal at the prompt.
- Never edit `deploy/*.sh`, `compose*.yml`, `Caddyfile` or `release.env` on the server, and never use the options `--no-safety-copy` or `--allow-downgrade` on your own.
- Never start or restart the stack by hand (`docker compose up -d`, `start`, `restart`, or `install.sh`, which starts it too) while `deploy/.update-state` says `STATE=running`, while an operation runs (see the start check below), or after a message with „stare mixtă” or „Nu porniți aplicația”. Plain `docker compose` does not take the lock and does not read `.update-state`; only the scripts do. Starting then can serve, or write into, data that are half restored.

**Ask the human and wait for a clear yes before:** `manage.sh restore`, `manage.sh rollback`, `manage.sh domain set`, `manage.sh domain clear`, `manage.sh domain restart`, `manage.sh update`, `manage.sh backup schedule` or `unschedule`, a manual after-restore rename of `.update-state` (only when `restore` could not do it), deleting old images, deleting any archive in the backups volume (`chapp-backup-*` too: an older one can be the only good copy from before some damage, and a deletion cannot be undone; the human names each file), lowering `BACKUP_KEEP` (the next backup deletes every archive beyond the new number), editing `deploy/.env`, starting the stack by hand (after the start check), and anything that stops the app (`docker compose stop`, `down`, `restart`, a server reboot). Say what will happen, what is lost (for restore and rollback: everything saved since the archive), and how long the app is down.

**Confirmations.** `restore`, `rollback`, `domain set` and `domain clear` read a confirmation word from standard input (`RESTAURARE`, `REVENIRE`, `da`). An assistant's shell usually has no input, so the prompt reads an empty answer and the script cancels („Restaurarea a fost anulată. Nu am schimbat nimic.”, „Revenirea a fost anulată. Nu am schimbat nimic.”, „Operația a fost anulată. Nimic nu a fost schimbat.”). That is safe. Get the yes in the conversation, then add `--yes`. Never add `--yes` without that yes.

**Stop and ask** (do not try a fix of your own) when: a message contains „REVENIREA A EȘUAT”, „stare mixtă”, „Contactați furnizorul” or „contactați suportul”; `install.sh` refuses because of an orphan database volume; an exit code or message is not in this reference; `deploy/.update-state` says `STATE=running` and you do not know whether a restore ran since; a command would need a secret.

**Long operations.** `update`, `rollback`, `restore` and a `--from-source` install stop the app or build for many minutes. If your shell kills commands after a timeout, a killed `update` or `rollback` leaves `STATE=running` and the app stopped. Prefer that the human runs these in their own terminal inside `tmux` or `screen`. If you run them, detach them and poll the log. Not proven yet: this wrapper is a plain shell construct that was never run on a real server.

First check that `sudo` works without a password prompt (a detached command cannot ask for one). If this prints `sudo needs a password`, the human runs the operation:

```
sudo -n true && echo "sudo ok" || echo "sudo needs a password"
```

Then start the operation with its own log, one log per operation (`update`, `rollback`, `restore`, `install`), so a later step does not overwrite an earlier log. `setsid -f` forks, so `sudo` returns at once and a timeout of your shell cannot reach the operation:

```
cd /opt/church-app/deploy
sudo -n setsid -f bash -c 'cd /opt/church-app/deploy && ./manage.sh update; echo "EXIT=$?"' > ~/church-app-update.log 2>&1 < /dev/null
```

A `--from-source` install (after the human's yes; a registry install that still needs the key cannot be detached, the human runs it) runs from `/opt/church-app` into its own log:

```
sudo -n setsid -f bash -c 'cd /opt/church-app && ./deploy/install.sh --from-source; echo "EXIT=$?"' > ~/church-app-install.log 2>&1 < /dev/null
```

For the others, after the human's yes: `./manage.sh rollback --yes` into `~/church-app-rollback.log`, `./manage.sh restore <name> --yes` into `~/church-app-restore.log`. A log name already used holds an older run: rename it first (`mv ~/church-app-update.log ~/church-app-update.log.1`). Poll every minute or two:

```
tail -n 5 ~/church-app-update.log
grep '^EXIT=' ~/church-app-update.log
pgrep -af '(deploy/|\./)(install|update|rollback|restore|backup|domain)\.sh'
```

The `pgrep` pattern matches a script started as `<path>/deploy/<name>.sh` (how `manage.sh` starts its command, and `./deploy/install.sh`) and as `./<name>.sh` from inside `deploy/`.

- The log shows a `sudo` message (for example that a password is required): **nothing started**. The human runs the operation.
- A line `EXIT=<code>` is there: **finished**. Read the code in the operation's exit-code section.
- No `EXIT=` line and `pgrep` lists the operation: **still running**. Wait and poll again. Meanwhile run nothing else on the stack: no other `manage.sh` command, no `docker compose up`, `stop` or `restart`.
- No `EXIT=` line and `pgrep` lists nothing, at two polls a minute apart (the first seconds after the start do not count): **died** (killed, server restarted). Stop and ask. Run the status check; `STATE=running` usually remains.

### Status check before every operation

None of these print a secret (with S3 set, an S3 error in `backup list` shows rclone's reason with the keys replaced by `***`):

```
cd /opt/church-app/deploy
pgrep -af '(deploy/|\./)(install|update|rollback|restore|backup|domain)\.sh' || echo "no operation running"
sudo docker compose -p church-app ps
sudo grep -E '^(STATE|FROM|TO|BACKUP)=' .update-state 2>/dev/null || echo "no .update-state"
sudo grep -E '^(APP_VERSION|REGISTRY|PUBLIC_URL|SERVER_PUBLIC_IP|COMPOSE_FILE)=' .env
sudo ./manage.sh domain show
sudo ./manage.sh backup list
df -h
```

**Start check.** Before any `docker compose -p church-app up -d` (or `start`, `restart`) that you propose: the `pgrep` line above must print `no operation running`, `.update-state` must not say `STATE=running`, and no earlier message said „stare mixtă” or „Nu porniți aplicația”. Then ask the human. If any of these fails, do not start the stack: follow the operation's own next step.

`manage.sh` with no argument (or `sudo ./manage.sh help`) prints the command list and exits 0. An unknown command prints „Comandă necunoscută: <nume>” and exits 2.

## Layout of an install

| Item | Value |
| --- | --- |
| Code | `/opt/church-app` (an unpacked release archive, or a git checkout of a release tag for source installs and older installs) |
| Scripts and state | `/opt/church-app/deploy` |
| Compose project | `church-app` (from `CHURCH_PROJECT` in the environment of the script, default `church-app`; `compose.yml` also says `name: church-app`) |
| Compose files | `compose.yml`; plus `compose.source.yml` for a `--from-source` install (through `COMPOSE_FILE` in `.env`) |
| Services | `postgres` (postgres:17-alpine), `backend` (port 3000 inside), `frontend` (port 3001 inside), `caddy` (caddy:2.11-alpine, the only one publishing ports 80 and 443) |
| Containers | no fixed names; Compose names them `church-app-postgres-1`, `church-app-backend-1`, `church-app-frontend-1`, `church-app-caddy-1`. Scripts also start throwaway `church-app-backend-run-<id>` containers |
| Volumes | `church-app_postgres_data` (database), `church-app_uploads` (uploaded files, `/app/uploads`), `church-app_backups` (archives, `/app/backups/install`), `church-app_caddy_data` (certificates), `church-app_caddy_config` (Caddy's saved config) |
| Networks | `church-app_app`; `church-app_proxy_admin` (internal, only `backend` and `caddy`; Caddy's admin API answers there as `caddy-admin:2019`, never published) |
| Images | `<REGISTRY>/church-app-backend:<APP_VERSION>` and `<REGISTRY>/church-app-frontend:<APP_VERSION>`; registry `local` for a source install. Image names do not carry the project name |
| Backup schedule | `/etc/cron.d/church-app-backup`, log `/var/log/church-app-backup.log` (the cron line sets `CHURCH_PROJECT=church-app`) |
| App user | uid 1001 in the backend image; archives and uploads belong to it, mode 600 |

Under a custom project name `<p>` (only through `CHURCH_PROJECT=<p>` in the environment of every script call; a value in `.env` is not read for this) the volumes are `<p>_postgres_data`, `<p>_uploads`, `<p>_backups`, `<p>_caddy_data`, `<p>_caddy_config`, the networks `<p>_app`, `<p>_proxy_admin`, and every `-p church-app` in this reference becomes `-p <p>`. The backup schedule carries `CHURCH_PROJECT=<p>` in its cron line, in its own file `/etc/cron.d/church-app-backup-<p>`, with the log `/var/log/church-app-backup-<p>.log`.

Caddy starts with `caddy run --resume`: after the first start, the config saved in `church-app_caddy_config` (domain, HTTPS) wins over `deploy/Caddyfile`. Editing the `Caddyfile` later has no effect, and `update` does not reapply it.

## State files

All in `/opt/church-app/deploy`, all git-ignored.

| File | Written by | Meaning |
| --- | --- | --- |
| `.env` | `install.sh` (mode 600, from `.env.example`); `update` and `rollback` rewrite only `APP_VERSION`; `restore` replaces only secrets | The settings and secrets of the stack. Compose reads it; `backend` gets it as `env_file` (the frontend does not). Non-secret keys you may read with an anchored grep: `APP_VERSION`, `REGISTRY`, `PUBLIC_URL`, `SERVER_PUBLIC_IP`, `COMPOSE_FILE`, `HTTP_PORT`, `HTTPS_PORT`, `BACKUP_KEEP`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`. Everything else is treated as secret |
| `.env.before-restore` | `restore`, when the archive has secrets | The `.env` from just before the last restore, mode 600. Secret. Every restore overwrites it, a repeated one too: if the human needs the one before the first restore, they copy it to a private place before restoring again |
| `.update-state` | `update`, `rollback` | Four lines: `STATE=`, `FROM=` (version before), `TO=` (version after), `BACKUP=` (the `chapp-preupdate-*` archive name, may be empty) |
| `.update-state.prev` | `update`, while it runs | The previous `done` record, put back when this update fails before its copy or ends with exit 1 or 2. It stays after the exit 3 with „REVENIREA A EȘUAT” and after an interruption (130); it is removed after the exit 3 with „Datele și versiunea nu au fost schimbate” (`STATE=unchanged`); a successful `rollback` removes it |
| `.update-state.after-restore` | `restore`, when it succeeds while `STATE=running` (by hand only when it could not) | The old `running` record, moved aside; nothing reads it |
| `.setup-code-shown` | `install.sh`, right after it printed a setup code | Makes a re-run say „Codul a fost deja afișat.” instead of issuing a new code. Removed when a fresh `.env` is written |
| `.lock` | every operation | `flock` on file descriptor 9; released by the system when the process ends. One operation at a time: „Altă operație rulează deja pe acest server. Așteptați să se termine și încercați din nou.” Never delete it to get past that message: wait |
| `.work/` | `restore`, `rollback`, a failed `update` | Work folder (mode 700) for the archive copy and the extracted files, secrets in plain text included. Removed after use; leftovers are removed by the next run |

`STATE=` values:

| Value | Meaning | What `rollback` does |
| --- | --- | --- |
| `running` | An `update` or `rollback` was interrupted, or the automatic rollback failed (update exit 3, „REVENIREA A EȘUAT”). Data may be mixed | Goes back to `FROM` with `BACKUP`. `update`, `install.sh`, `domain set`, `domain clear` and `domain restart` refuse until then; `restore` only warns |
| `done` | The last successful update (after an update exit 2 it can be an older one) | Goes back to `FROM` with `BACKUP`, losing everything saved since. A human decision only |
| `unchanged` | The last update stopped before it touched the data or the version (update exit 3 of the second kind). On a full disk the file is removed instead, so that case can also show no file | Refuses: nothing to undo |
| file absent | No update to undo (none made, rolled back, or moved aside after a restore) | Refuses: „Nu există nicio actualizare de anulat.” |

Inside the volumes: `church-app_backups` holds `install/chapp-backup-*.tar.gz` and `install/chapp-preupdate-*.tar.gz` (plus `.backup-work.*` folders left by a killed run, removed by the next one). `church-app_uploads` can hold `.restore-staging` and `.restore-old` (a restore in progress or failed in the middle) and `.restore-old.<epoch>` (older leftovers kept on purpose).

## Not proven yet

These were never run on a real internet server. Tell the human when an operation depends on one, and check the result by hand:

- Coolify: nothing in a real Coolify interface yet. To be checked by the author on a real Coolify: the screen and button names (Docker Compose Empty, Domains, „Keep prefixes”, S3 Storages, the `postgres` Backups and the `Backend: uploads` storage backup and their restore), that `SERVICE_URL_FRONTEND` is `https://<host>` with no port, the container and volume names (`<service>-<id>`, `<id>_<volume>`), the names of Coolify's backup files in the bucket, that the bootstrap's account check finds Coolify's database as `coolify-db`, and the arm64 images on a real Arm runner and server. The migration rehearsal `deploy/tests/migrate-existing.sh` (made-up data only) has not been run in its Coolify form yet.
- A public certificate (Let's Encrypt) obtained by `domain set` or the wizard's „Adresa” step on a real server, and its renewal after network problems.
- A server reboot: services have `restart: unless-stopped`, but no reboot was tried on a real server.
- Upload to a real S3 bucket, the download of an archive from S3 onto a new server ([backup-restore.md](backup-restore.md#archive-from-s3)), and the assumption that the pinned `rclone/rclone:1.68.2` image runs as root (it must read archives owned by uid 1001, mode 600). A first upload failing with „Permission denied” points there.
- The `create-admin` recovery for a lost first admin password.
- Also not proven: `update` with a real registry on an internet server; a restore on a new server end to end; the cron schedule over several days; the old-image cleanup commands; an install behind NAT; `--from-source` on a 2 GB server; the `./backups` mode 700 case; the detached-run wrapper above.
