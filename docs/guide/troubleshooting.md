# When something goes wrong

A guide for the developer who administers the server. The commands are run from `/opt/church-app/deploy`, with `sudo`. They use `-p church-app`, the Compose project name; the guide assumes a single installation per server. The messages between quotation marks are the ones the scripts print (in Romanian, with an English explanation next to them). See also [Update and rollback](update-rollback.md) and [Backups and restore](backup-restore.md). On Coolify none of this applies: see [deploy/COOLIFY.md](../../deploy/COOLIFY.md), section 7.

## First: what is running and what the log says

```
cd /opt/church-app/deploy
sudo docker compose -p church-app ps
sudo docker compose -p church-app logs backend --tail 100
sudo docker compose -p church-app logs caddy --tail 100
sudo docker compose -p church-app logs frontend --tail 100
```

The services are `postgres`, `backend`, `frontend` and `caddy`. The status column in `ps` shows `healthy` for the healthy ones and `Restarting` for one that starts and crashes. The logs do not contain passwords, but they may contain addresses and names: do not publish them without reading them. For a quick probe: `curl -I http://203.0.113.10` from your computer.

## Table: what you see, why, what you do

| What you see | Why | What you do |
| --- | --- | --- |
| The server's address does not answer after the installation | The provider's firewall does not have 80 and 443 open; or the installation did not finish; or a service is crashing | See `ps`. Check the firewall rules (80 and 443 from anywhere) in the provider's panel, not in `ufw`: ports published by Docker are not filtered by `ufw`. If the installation said "Aplicația nu a devenit sănătoasă în timp util." ("The app did not become healthy in time."), read the `backend` log (below) |
| `domain set`: "Domeniul nu duce încă la acest server" ("The domain does not lead to this server yet") | The DNS (A) record does not show the server's address or has not propagated | Check with `dig +short app.exemplu.ro` that the server's address is returned; wait for propagation (minutes, sometimes hours) and repeat |
| `domain set`: "Asistentul de configurare nu este terminat încă" ("The setup wizard is not finished yet") | The domain can only be changed after the wizard is finished | Finish the wizard in the browser or set the domain at the "Adresa" step, then repeat. Details in the [installation guide](install-hetzner.md#8-the-domain-and-https) |
| `domain set` says the app is not running | `backend` is stopped or crashing | `ps`, the `backend` log; if an update did not finish, first `sudo ./manage.sh rollback` (not if you have done a `restore` since: see [Restoring on the same server](backup-restore.md#restoring-on-the-same-server)) |
| The HTTPS certificate does not arrive (the browser shows a warning or connection refused on `https://`) | Port 80 or 443 blocked (the certificate is obtained through them); wrong DNS; too many attempts at the certificate authority | The `caddy` log: certificate errors appear there. Open 80 and 443 in the provider's firewall, check DNS and wait. Do not change the domain over and over: the authorities limit attempts |
| `update`: "Nu este destul spațiu pe disc pentru actualizare" ("There is not enough disk space for the update") | The disk has less than 3 GB free; usually old images pile up | `df -h`; delete the [old images](update-rollback.md#old-images) (not `docker system prune`); repeat `update`. Nothing was changed |
| `update` exits with 2 | The new version did not become healthy in time (long migration, mismatched Compose files or an error in the app); the script rolled back by itself | The app is running on the old version. Read the `backend` log. If you ran `update` without first downloading the new tag, download it and repeat. For a large database: a higher `UPDATE_HEALTH_SECONDS` |
| `update` exits with 3, message "REVENIREA A EȘUAT" ("THE ROLLBACK FAILED") | The automatic rollback failed (usually a full disk) | Fix the cause from the messages (`df -h`), then `sudo ./manage.sh rollback --yes`. The `chapp-preupdate-*` copy stays, do not delete it |
| `update` exits with 3, message "Datele și versiunea nu au fost schimbate" ("The data and the version were not changed") | The copy before the update failed (usually a full disk; read the message above it for the exact cause) and the current version did not start again | There is nothing to undo. Free up space, then `sudo docker compose -p church-app up -d` or repeat `sudo ./manage.sh update`. Do not run `rollback` |
| `rollback`: "… nu este nimic de anulat" ("there is nothing to undo") or "Nu există nicio actualizare de anulat." ("There is no update to undo.") | The last update stopped before it touched the data (`.update-state` with `unchanged`) or there is no update to undo | Do nothing with `rollback`. If the app is not running: `sudo docker compose -p church-app up -d`. For an older copy: `manage.sh restore` |
| `update`: "O actualizare anterioară … a fost întreruptă sau nu s-a încheiat" ("A previous update … was interrupted or did not finish"); or `domain` or startup: "O actualizare nu s-a terminat (vezi …/.update-state)" ("An update did not finish (see …/.update-state)") | An `update` was interrupted (the `.update-state` file with `running`) | `sudo ./manage.sh rollback` (brings back the version and data from before the update), **but not if you have done a `restore` since**. A successful restore renames `.update-state` by itself; if the message still appears after a restore (it printed "Atenție: nu am putut redenumi …", meaning "Warning: I could not rename …", or it was done with older scripts), see the after-restore step in [Restoring on the same server](backup-restore.md#restoring-on-the-same-server) and do not run `rollback` |
| `restore`: "Atenție: o actualizare nu s-a terminat (vezi …/.update-state)" ("Warning: an update did not finish") | `restore` only warns and continues; it does not refuse. If it succeeds, it renames `.update-state` to `.update-state.after-restore` by itself and says that `rollback` is no longer offered | Do not run `rollback` after a restore. Only check `APP_VERSION`, as in the after-restore step in [Restoring on the same server](backup-restore.md#restoring-on-the-same-server) |
| `backend` restarts endlessly (`Restarting` in `ps`) | `.env` incomplete or with a wrong value, for example `PUBLIC_URL` is missing (in production the backend refuses to start without it); the database does not answer; a migration fails | The `backend` log: the last lines give the reason. If you edited `.env`, fix it and run `sudo docker compose -p church-app up -d`. If it started right after an update and you accept losing what was saved since, `rollback` (see "When to use `rollback`" below) |
| The setup wizard appears again, and the `backend` log prints "Atenție: baza de date este goală (asistentul de configurare nu are încă un administrator), dar folderul uploads conține deja fișiere. …" ("Warning: the database is empty (the setup wizard has no administrator yet), but the uploads folder already contains files. …") | The database is new and empty (its volume was lost or replaced; or, on an installation moved from the old configuration, the `uploads` folder is a folder on the server, not a volume), but the uploaded files belong to the previous installation. It is only a warning: the app starts | Do not go through the wizard. Check the volumes with `sudo docker volume ls` (`church-app_postgres_data` must exist). If the data was lost, restore the latest copy: [Restoring on the same server](backup-restore.md#restoring-on-the-same-server) |
| The app answers "503" | Caddy answers 503 when `backend` or `frontend` do not respond, for any reason: maintenance during an `update`, but also a crashed service | See `ps` and the `backend` log. `rollback` only if `.update-state` says `STATE=running` (see below) |
| A database volume remained, but `.env` is missing | A previous installation lost its `.env` | See below |
| "Altă operație rulează deja pe acest server" ("Another operation is already running on this server") | Another `manage.sh` command holds the lock (or the scheduled backup is running) | Wait and repeat; the lock is released by itself at the end |
| `backup schedule`: "… are nevoie de cron" ("… needs cron") | The `cron` package is missing | `sudo apt install -y cron` |
| After an old installation, documents (certificates, letters) are no longer issued: "Completați numele bisericii în Setări înainte de a emite documente." ("Fill in the church name in Settings before issuing documents.") | The church name setting is empty | See below |

## When to use `rollback`

Do not use `rollback` as a remedy for every fault. It puts back the copy made right before the last update and **loses everything saved from that update onward**, sometimes days of data. First check the state, without printing secrets:

```
sudo grep -E '^(STATE|FROM|TO)=' /opt/church-app/deploy/.update-state
```

- `STATE=running`: an interrupted update, or one whose rollback failed; the data may be in a mixed state. Run `sudo ./manage.sh rollback`. **Exception:** if you have done a `restore` in the meantime, do not run `rollback` (it would put the pre-update copy on top of the restored data); follow the after-restore step in [Restoring on the same server](backup-restore.md#restoring-on-the-same-server).
- `STATE=done`: the last successful update (it may be an older one, if the current one exited with 2). `rollback` undoes the update together with the data after it; use it only if the problem started right after the update and you accept the loss. Otherwise read the logs and fix the cause.
- `STATE=unchanged` or the file is missing: there is nothing to undo; `rollback` refuses.

## A database volume without `.env`

`install.sh` refuses: "Există deja o bază de date a unei instalări anterioare (volumul church-app_postgres_data), dar fișierul .env lipsește" ("A database from a previous installation already exists (the volume church-app_postgres_data), but the .env file is missing"). New keys would not open the existing database, so the script generates nothing. Options:

1. Put the old `.env` back in `/opt/church-app/deploy` (from another `deploy/` folder on the server or from wherever you kept it), make it private (`sudo chmod 600 .env`) and run the installation again: `cd /opt/church-app && sudo ./deploy/install.sh`.
2. If you no longer have it, but you have a backup: `secrets.env` in the archive holds the keys, including `DB_USER` and `DB_PASSWORD`, and `.env` can be rebuilt from them. `manage.sh restore` does not help here, because it needs `.env` and never replaces `DB_*`.
3. Only if the data is no longer needed: first delete the installation's containers, by the Compose project label, then the volume. **This permanently deletes the database.**

   ```
   sudo docker ps -aq --filter label=com.docker.compose.project=church-app | xargs -r sudo docker rm -f
   sudo docker volume rm church-app_postgres_data
   ```

   Do not use `docker compose -p church-app down` here: without `.env`, Compose may stop at the required variables in `compose.yml`, and the containers would stay and keep the volume in use. If there are no containers, the first command does nothing. Then run the installation again (`cd /opt/church-app && sudo ./deploy/install.sh`). Do not use `docker volume prune`. The commands have not been run on a real server: not proven yet.

That is why you should keep a copy of `.env` off the server, like the archives ([Copying off the server](backup-restore.md#copying-off-the-server)); it holds the database and app keys.

## The `./backups` directory with mode 700

The standard installation uses the Docker volume `backups` and does not have this problem. The case appears on an installation coming from the old `docker-compose.prod.yml` configuration, where `./backups` on the server is shared with another service: a folder with mode 700 owned by another user blocks the `install` subfolder in which the app (user 1001) writes the copies, and the copy fails with a permissions error. Check who else writes to `backups` before changing anything: `chown 1001 backups` can break the other service's writes. Safer: `sudo chown 1001 backups/install` (and `sudo chmod 700 backups/install`). Not proven yet on a real server.

## An old installation with an empty church name

An older installation, with the church name setting empty, no longer issues documents (certificates, letters) and answers: "Completați numele bisericii în Setări înainte de a emite documente." ("Fill in the church name in Settings before issuing documents.") It is not a fault: a document's header must not go out without a name. An administrator fills in the name under **Settings**; after saving, documents are issued again. On a new installation, the name is asked for in the wizard.

## Other things to check

- **Password lost during setup**: resetting by email does not work yet; see [Password lost during setup](install-hetzner.md#password-lost-during-setup).
- **After editing `.env`** restart the app: `sudo docker compose -p church-app up -d`. Values in `.env` are not applied to containers that are already running.
- **Passkeys** stop working after the domain changes; users log in with their password and re-create them. See [The domain and passkeys](install-any-server.md#the-domain-and-passkeys).
- **Space**: `df -h`, then `sudo docker system df` shows how much Docker takes up (read only).
- **Interrupted restore**: the app stays stopped with a message that says what to do; the restore can safely be repeated.

If none of this helps: gather the output of the command that failed and the `backend` log (without `.env`) and send them to the app provider.

## What has not been proven yet

- Obtaining a real public certificate and renewing it after network problems: not proven yet.
- Rebooting the server: the services start by themselves (`restart: unless-stopped`), not proven yet on a real server.
- The `./backups` case with mode 700 was described from release notes, not reproduced on a server.
