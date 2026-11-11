# Troubleshooting

Part of the [operator reference](OPERATOR.md). Read its safety rules first. People guide: [troubleshooting.md](../troubleshooting.md).

## Troubleshooting decision table

Start with the status check of [OPERATOR.md](OPERATOR.md#status-check-before-every-operation), then the logs (they hold no passwords, but may hold names and addresses; summarise them, do not publish them):

```
cd /opt/church-app/deploy
sudo docker compose -p church-app logs backend --tail 100
sudo docker compose -p church-app logs caddy --tail 100
sudo docker compose -p church-app logs frontend --tail 100
```

| Symptom | Check | Action | Ask first? |
| --- | --- | --- | --- |
| Address does not answer after install | `ps`; provider firewall (80, 443 from anywhere); install's last message | Open the ports in the provider's panel (the human); if „Aplicația nu a devenit sănătoasă în timp util.”, read the backend log | Firewall: the human does it |
| `backend` shows `Restarting` | Last lines of the backend log | Missing or wrong value in `.env` (for example no `PUBLIC_URL`), database not answering, failed migration. A wrong `.env` value: the human fixes it, then, after the [start check](OPERATOR.md#status-check-before-every-operation) and the human's yes, `sudo docker compose -p church-app up -d`. Started right after an update: tell the human; `rollback` only on their decision | Yes |
| The wizard shows again; the backend log has „Atenție: baza de date este goală (asistentul de configurare nu are încă un administrator), dar folderul uploads conține deja fișiere. …” (a warning at start, the app runs) | `sudo docker volume ls` (`church-app_postgres_data` must exist) | The database volume was lost or replaced while the uploads are the old install's; or a migrated install whose `uploads` is a bind mount (a host folder) got a new, empty database. Not another project name: `uploads` is a project-scoped volume, so a new name gets empty uploads too and no warning. Stop and ask; do not go through the wizard (whoever claims it owns the install). The way back is the human's choice, usually a `restore` of the latest archive | Yes |
| Caddy answers 503 („Aplicația se actualizează. …”) | `ps`; `.update-state` | An update is running (wait), or `backend`/`frontend` is down (read logs). `rollback` only when `STATE=running` and no restore ran since | Yes, for rollback |
| `update` exit 2 | Backend log | Old version runs. Usual causes: tag not fetched first, long migration (`UPDATE_HEALTH_SECONDS`), app error. Never `rollback` | Before repeating |
| `update` exit 3, „REVENIREA A EȘUAT” | `df -h`; `.update-state` says `running` | Free space (the [disk recipe](#free-disk-space)), then `sudo ./manage.sh rollback --yes`. Keep the `chapp-preupdate-*` copy | Yes |
| `update` exit 3, „Datele și versiunea nu au fost schimbate” | `.update-state` says `unchanged`, or there is no file | Free space (the [disk recipe](#free-disk-space)), then, after the [start check](OPERATOR.md#status-check-before-every-operation), `sudo docker compose -p church-app up -d` or `update` again. Never `rollback` | Yes |
| „Nu este destul spațiu pe disc pentru actualizare …” | `df -h`; `sudo docker system df` (read-only) | The [disk recipe](#free-disk-space); never prune | Yes |
| „O actualizare anterioară … a fost întreruptă sau nu s-a încheiat. …” or „O actualizare nu s-a terminat (vezi …/.update-state), …” | Did a `restore` run since that update? Ask the human | No restore since: `sudo ./manage.sh rollback --yes`. A successful restore renames the record itself, so this after a restore means it printed „Atenție: nu am putut redenumi …” or ran with older scripts: the `sudo mv` of the [after-restore step](backup-restore.md#after-restore-step), never `rollback` | Yes |
| `rollback`: „… nu este nimic de anulat” or „Nu există nicio actualizare de anulat.” | `.update-state` | Nothing to undo. App down: after the [start check](OPERATOR.md#status-check-before-every-operation) and the human's yes, `sudo docker compose -p church-app up -d`. Older data wanted: `restore` | For restore |
| `rollback`: „Copia … nu mai există pe server …” | `backup list` | Stop and ask; the human may choose `APP_VERSION=<FROM>` in `.env` first, then a `restore` (that order; see [No pre-update copy](update-rollback.md#no-pre-update-copy)) | Yes |
| `domain set`: „Domeniul nu duce încă la acest server. …” | `dig +short app.exemplu.ro` against `SERVER_PUBLIC_IP` | Wait for DNS propagation (minutes to hours), then repeat once | Yes |
| `domain set`: „Asistentul de configurare nu este terminat încă. …” | The human's browser | The human finishes the wizard (or sets the domain at „Adresa”) | No |
| `domain set`: „Aplicația (serverul backend) nu rulează, …” | `ps`, backend log, `.update-state` | `STATE=running`: the `running` row above (never start the app by hand then). Otherwise, after the [start check](OPERATOR.md#status-check-before-every-operation) and the human's yes, `sudo docker compose -p church-app up -d` | Yes |
| No certificate (browser warning, refused `https://`) | Caddy log; ports 80 and 443 from outside; `dig` (A and AAAA) | Fix firewall or DNS, wait. Do not change the domain repeatedly: authorities limit attempts | Yes |
| `domain show`: „Atenție: aplicația folosește încă altă adresă decât cea din setări. …” | — | `sudo ./manage.sh domain restart` | Yes (brief restart) |
| `domain` exit 3 | `domain show`; Caddy log | Stop and ask; then `domain set <name>` or `domain clear` again | Yes |
| „Altă operație rulează deja pe acest server. …” | The `pgrep` line of the [status check](OPERATOR.md#status-check-before-every-operation) (a running operation shows as `deploy/<name>.sh`, not as `manage.sh`; a scheduled backup shows as `deploy/backup.sh`) | Wait and repeat; never delete `.lock` | No |
| `backup schedule`: „Programarea are nevoie de cron, …” | `ls /etc/cron.d` | `sudo apt install -y cron`, repeat | No |
| Scheduled backup missing a day | `sudo tail -n 50 /var/log/church-app-backup.log` | A taken lock skips that day; run `backup run` by hand | No |
| `backup run`: „O altă copie de siguranță rulează chiar acum (din asistent sau din aplicație). Nu am făcut o copie nouă. Așteptați câteva minute și încercați din nou.” | Nothing to check: a backup started from the app holds the database lock | Wait a few minutes and repeat `backup run` | No |
| `backup run`: „Copia de siguranță a eșuat. Verificați jurnalele serverului: docker compose -p church-app logs backend (în /opt/church-app/deploy)” | The backend lines printed above it; `sudo docker compose -p church-app logs backend --tail 100`; `df -h` | Fix the cause the log names (disk full: the [disk recipe](#free-disk-space)), then repeat | No |
| S3 upload failed | rclone's lines (keys shown as `***`) | The human checks `BACKUP_S3_*`; „Permission denied”: rclone not running as root, tell the vendor | The human edits `.env` |
| `restore`: „Aplicația rămâne oprită, pentru că datele sunt într-o stare mixtă: …” | The message names the safety copy | Stop and ask; `manage.sh restore <safety copy>` or the same restore again after the fix; keep `.restore-old` | Yes |
| `install.sh`: „Există deja o bază de date a unei instalări anterioare (volumul …), dar fișierul .env lipsește …” | Is the old `.env` anywhere (another `deploy/` folder, the human's private copy)? | Stop and ask. The human puts back the old `.env` (`sudo chmod 600 .env`) and runs `install.sh` again; or rebuilds `.env` from `secrets.env` of an archive with the vendor (`DB_USER`, `DB_PASSWORD` are in it). Deleting the volume is the human's last resort only; never `docker volume prune` | Yes |
| Documents refused: „Completați numele bisericii în Setări înainte de a emite documente.” | — | Not a fault: an admin fills the church name in Settings | No |
| Passkeys fail after a domain change | — | Expected; users sign in with their password and make new passkeys | No |
| Lost first admin password during setup | — | [create-admin recovery](install.md#setup-wizard), run by the human | Yes |
| Old install from `docker-compose.prod.yml`: backups fail with a permission error on `./backups/install` | Who else writes in `./backups` | `sudo chown 1001 backups/install` and `sudo chmod 700 backups/install`, not on `backups` itself. Not proven yet | Yes |
| Arm64 server: „Nu pot descărca imaginea backend. Verificați conexiunea și cheia.” | `uname -m` says `aarch64` | That version has no arm64 image yet (the ARM release workflow did not run for it): ask the vendor, or use `--from-source` | Yes |

### Free disk space

When the human asks to free space, or `update` refuses for space:

1. Look, read-only: `df -h` and `sudo docker system df`.
2. Propose only the [old-image list](update-rollback.md#old-images). Show the list to the human and delete it only after their yes.
3. Archives in the backups volume, `chapp-backup-*` included, are deleted only when the human chooses them by name, each file. Never a `chapp-preupdate-*` archive, never the one named in `BACKUP=`. Do not lower `BACKUP_KEEP` to make room without the human's yes: the next backup then deletes every archive beyond the new number.
4. Never `docker system prune`, `docker volume prune` or `docker image prune`.

When nothing here fits: collect the failing command's output and the backend log (never `.env`), and give them to the human for the vendor.

## Coolify

On Coolify there is no `deploy/.env`, no `manage.sh` and no `docker compose -p church-app`: the logs are in Coolify (the resource, then Backend, Frontend or `postgres`, then Logs), read by the human or, on the server, with the container names from `sudo docker ps --format '{{.Names}}'` and `sudo docker logs --tail 100 <name>`. Summarise logs; never ask the human to paste Environment Variables. Messages of the bootstrap: [install.md](install.md#messages-of-coolify-bootstrapsh-and-next-step); of the first deploy: [install.md](install.md#coolify-failure-signs-at-the-first-deploy).

| Symptom | Check | Action | Ask first? |
| --- | --- | --- | --- |
| Every page loads, but every action fails; backend log „Coolify a tăiat prefixul /api/v1. …” | Backend „Path prefixes” | The app answers anyway; set „Keep prefixes”, Redeploy | No |
| `https://<domain>/api/v1/setup/status` answers with the frontend's 404 page | Backend „Domains” | The Backend needs `https://<domain>/api/v1` (same host as the Frontend). Fix, Redeploy | No |
| Backend restarts in a loop | Backend log, first error lines | Address messages („Coolify nu a dat adresa site-ului: …”, „Adresa site-ului primită de la Coolify …”): fix the Frontend's domain. „EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.”: the value of `SERVICE_HEX_64_EMAILKEY` (the human checks it, with the kit). Database errors: is `postgres` running and healthy; was `SERVICE_PASSWORD_64_DBPASSWORD` changed after the first deploy (then put the first value back, from the kit) | Yes |
| Setup code lost, no admin yet | — | The human presses Restart; a new code is in the Backend log | No |
| The wizard shows on a live install | `curl -s https://<domain>/api/v1/setup/status` | The resource runs on an empty database (a new resource without the data, or a lost volume). Stop and ask; do not go through the wizard. The way back is a restore ([backup-restore.md](backup-restore.md#coolify-backups-and-restore)) | Yes |
| Saved e-mail password does not work after a restore or a migration; backend log „Web push is off: the VAPID keys could not be loaded (…)” | Was the kit's `EMAIL_SETTINGS_ENCRYPTION_KEY` put in `SERVICE_HEX_64_EMAILKEY` before the first deploy? | The human puts the kit's value back, Restart. Without the old key the saved password cannot be read: the human types the e-mail password again in Setări | Yes |
| Phones get no notifications after a move | `VAPID_*` in the resource | The old pair must be in `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (both); otherwise people allow notifications again on each device | Yes |
| Passkeys fail after a move | `WEBAUTHN_RP_ID` against the old install's name | [migrate-existing.md](migrate-existing.md), step 2 | Yes |
| Pull fails: `unauthorized`/`denied` | Did the vendor replace the key? | [Key replaced](update-rollback.md#coolify-key-replaced) | The human types the key |
| Pull fails: `manifest unknown` or `no matching manifest` | `APP_VERSION`; `uname -m` | Wrong version, or no image for this processor yet | Yes |
| Coolify's database backup fails | The backup's log in Coolify; the S3 storage check | Wrong S3 keys or endpoint (with `https://`), a key without write access to the bucket, or full disk (`df -h`) | The human edits the storage |
