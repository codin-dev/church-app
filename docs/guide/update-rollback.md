# Update and rollback

A guide for the developer who administers the server. It assumes an installation done following [Install on a Hetzner server](install-hetzner.md) or [Install on any other server](install-any-server.md): the code in `/opt/church-app`, the `manage.sh` commands run from `/opt/church-app/deploy`. The quoted messages are the ones the scripts print (in Romanian, with an English explanation next to them). On Coolify none of this applies: see [deploy/COOLIFY.md](../../deploy/COOLIFY.md), section 11.

The guide assumes **a single installation per server**, the supported setup. The Compose project name is `church-app` (the `CHURCH_PROJECT` variable can change it, but do not use it to keep two installations on the same server). The commands below use `-p church-app`; only Docker volumes and networks carry the project name (for example `church-app_backups`), images do not.

## What `update` does

`manage.sh update` holds a single operation per server at a time (a lock file) and, in order:

1. Checks: no unfinished update remains, the requested version differs from the installed one, it is not older (see `--allow-downgrade`), the disk has at least 3 GB free.
2. Downloads the new version's images (or builds them from the code, on a `--from-source` installation). If something fails here, the app keeps running, unchanged.
3. Enters maintenance: stops `frontend` and `backend`; Caddy answers with 503 while this lasts. From here the app is down.
4. Makes a backup of the current data (`chapp-preupdate-*`, the database, the uploaded files and the secrets) and checks that there is room on the disk for a possible rollback.
5. Writes the new `APP_VERSION` into `.env` and starts `backend` and `frontend` with the new images. The backend runs the database migrations at startup.
6. Waits for both services to be healthy (at most 180 seconds each).
7. If they did not become healthy: it rolls back to the old version by itself, with the data from the copy (exit 2).
8. If it succeeded: deletes the older `chapp-preupdate-*` copies and keeps the one from this update. Going back to a version from before the previous update is no longer possible.

`update` never deletes old images (see [Old images](#old-images)).

## How to update

First download the new version's release archive, then run `update`. The order matters: the Compose files (`compose.yml`, `.env.example`, `Caddyfile`) come from the downloaded folder, not from the target version's images. If you run `update 0.0.3` on a 0.0.2 folder, the new images start with the old files. When the folder has `release.env`, the script warns (see below); without `release.env`, the mismatch only shows if the new version does not start (exit 2).

For a registry installation, `release.env` in the downloaded folder gives the version and the registry address (a `REGISTRY=` value in `.env` takes priority over it):

```
read -rsp 'Access key: ' KEY && echo
curl -fL -H "Authorization: Bearer $KEY" -H "Accept: application/octet-stream" <archive-address> | sudo tar -xz -C /opt/church-app
unset KEY
cd /opt/church-app/deploy
sudo ./manage.sh update
```

`<archive-address>` is the address of the new version's archive, received from the provider. Unpacking over the existing folder replaces only the files of `deploy/`; `.env`, the update record and the data are not in the archive and are not touched. With no argument, `update` reads `APP_VERSION` from `release.env`; you can also give the version explicitly:

```
sudo ./manage.sh update 0.0.3
```

If you give an explicit version, it must be the same as the downloaded release. When `APP_VERSION` in `deploy/release.env` differs from the given version, the script warns and continues: "Atenție: release.env din … este al versiunii …, nu al versiunii cerute …: fișierele Compose din acest folder nu sunt ale versiunii …." ("Warning: the release.env in … belongs to version …, not to the requested version …: the Compose files in this folder are not those of version ….") and "Pentru o actualizare sigură descărcați întâi eticheta versiunii … (release tag) de la furnizor în …, apoi rulați: manage.sh update" ("For a safe update, first download the tag of version … (release tag) from the provider into …, then run: manage.sh update"; the folder named is `/opt/church-app`, the code folder), then "Dacă această actualizare se termină cu ieșire 0, după ce descărcați eticheta nu mai rulați manage.sh update (versiunea este deja instalată), ci aplicați fișierele Compose noi cu: docker compose -p church-app up -d (în …)" ("If this update ends with exit 0, after you download the tag do not run manage.sh update again (the version is already installed), but apply the new Compose files with: docker compose -p church-app up -d (in …)"). If you see the warning, do not interrupt the update (an interruption leaves `STATE=running`): let it finish or roll back by itself, then look at the exit code:

- **Exit 2** (it rolled back to the old version by itself): download the release archive of the requested version (the commands above, without `manage.sh update`), then run `sudo ./manage.sh update` again, with no version.
- **Exit 0** (the new version is running, but with the old Compose files): running `update` again no longer helps, because it only says "Versiunea … este deja instalată. Nu e nimic de făcut." ("Version … is already installed. Nothing to do.") and restarts nothing. Download the release archive of the requested version (the commands above, without `manage.sh update`), then apply the new Compose files:

  ```
  cd /opt/church-app/deploy
  sudo grep '^STATE=' .update-state
  sudo docker compose -p church-app up -d
  ```

  Run `up -d` only if `grep` shows `STATE=done` and no other `manage.sh` command is running on the server. Compose reads `compose.yml` and `.env` from this folder (with `APP_VERSION` already on the new version) and recreates only the services whose configuration changed. Then check with `sudo docker compose -p church-app ps` that all are `healthy`.

The simplest is not to end up here: download the release archive first, then run `update`. Without `release.env` (or with the one from a code folder, with `<...>`) it cannot be checked, so no warning appears. If the folder has no `release.env` and you do not give the version, the script says: "Nu știu la ce versiune să actualizez." ("I do not know which version to update to.")

The image access key: if the `REGISTRY_KEY` variable is in the environment or in `.env`, `update` authenticates by itself; the installation guides recommend not keeping the key in files, so Docker usually uses the login done at installation (`docker login`). If the download fails with "Autentificarea … a eșuat" ("Authentication … failed") or "Nu pot descărca imaginea" ("I cannot download the image"), log in again or give the key as at installation: `sudo REGISTRY_KEY=... ./manage.sh update` (do not put it in the command history; prefer `docker login`).

**Installing from source (`--from-source`).** `update` does not download images, it builds them from the code folder. First download the new tag (`sudo git fetch --depth 1 origin tag <version-tag>` and `sudo git checkout <version-tag>` in `/opt/church-app`), then run `sudo ./manage.sh update`. The version is named `source-<short hash>`. The git tree must be clean (tracked files unmodified), otherwise the script refuses: "Codul sursă are modificări nesalvate" ("The source code has unsaved changes"). The build takes a few minutes.

**A new PostgreSQL version.** Before it stops anything, `update` compares the PostgreSQL version that made the database files with the one in the new `compose.yml`. When they differ (for example a database made by PostgreSQL 15 and a release on 17), it refuses with exit 1 and changes nothing: "Versiunea nouă folosește PostgreSQL 17, iar baza de date de acum a fost făcută cu PostgreSQL 15. …" ("The new version uses PostgreSQL 17, and the current database was made with PostgreSQL 15. …"). Do not run `docker compose up -d` with the new files. To move: take a backup (`manage.sh backup`) and copy it off the server, make a new install of the new version, then restore the backup there ([Restoring on a new server](backup-restore.md#restoring-on-a-new-server)).

While it runs, the app is down (maintenance). Run the command in a terminal that does not close by itself (`tmux` or `screen`), so an SSH disconnect does not interrupt it. An interruption (Ctrl+C, disconnect) leaves the file `deploy/.update-state` with `STATE=running`; the script then says: "Actualizarea a fost întreruptă." ("The update was interrupted.") and asks for `manage.sh rollback`.

### Options

- `--allow-downgrade`: a version older than the installed one is refused ("Versiunea … este mai veche decât cea instalată", "Version … is older than the installed one"), because new data may not work with it. `sudo ./manage.sh update 0.0.1 --allow-downgrade` allows it; use it only if you understand the risk. To go back after a successful update, `rollback` is the right way, not this.
- `UPDATE_HEALTH_SECONDS`: how many seconds the script waits for each service to be healthy (default 180). A long migration on a large database can exceed the time and turn a good update into an automatic rollback (exit 2, safe, but with no result). For a large database give a larger value: `sudo UPDATE_HEALTH_SECONDS=600 ./manage.sh update`. The variable is given after `sudo`, not before it, so it reaches the script.
- `UPDATE_MIN_DISK_KB`: the free space threshold (default 3145728 KB, that is 3 GB). Do not lower it; it would hide a real problem.

## Exit codes of the `update` command

| Code | What happened and what you do |
| --- | --- |
| 0 | Succeeded (or the requested version was already installed: "Nu e nimic de făcut." means "Nothing to do."). The app is running on the new version. |
| 1 | Failed, with no changes: a check or the download failed before maintenance, or maintenance stopped before touching the data, and the app started again on the old version. Read the message, fix the cause (disk, connection, key) and repeat. |
| 2 | Failed and rolled back by itself to the old version, with the data from the copy: "Am revenit la versiunea …; datele sunt cele de dinainte de actualizare." ("I went back to version …; the data is what it was before the update.") The app is running on the old version. Read the backend log (`docker compose -p church-app logs backend --tail 100`), look for the cause (failed migration, old Compose files, a wait time too short for a large database) and repeat. |
| 3 | Failed, and the rollback failed too (the message starts with "REVENIREA A EȘUAT", "THE ROLLBACK FAILED"): the app may be stopped or in a mixed state. The `chapp-preupdate-*` copy is kept, do not delete it. Fix the cause from the messages (usually disk space: `df -h`) and repeat the rollback with `sudo ./manage.sh rollback --yes`. |
| 3 | Failed, and nothing was changed (the data and the version are what they were before): the copy before the update failed (usually for lack of space; other causes: the database did not start, the app could not be stopped, there is no room for a possible rollback), and the current version did not start again. Read the message above, which gives the cause. There is nothing to undo. After you free up space, start the app with `sudo docker compose -p church-app up -d` (in `deploy/`) or repeat `sudo ./manage.sh update`. Do not run `manage.sh rollback`: it refuses in this case, so that it does not put the copy of an older update on top of the data. |

How to tell the two exit 3 cases apart: read the message. The one with "REVENIREA A EȘUAT" asks for `rollback`; the one that says "Datele și versiunea nu au fost schimbate" ("The data and the version were not changed") asks for starting the app or repeating the update.

## Rollback (`rollback`)

`manage.sh rollback` brings back the version from before the last successful update, **with the data from the copy made right before it**. Everything saved after the update (members added, files uploaded, changes) is lost. Use it when the new version starts but does not behave correctly.

```
sudo ./manage.sh rollback
```

The command prints what it will replace and asks you to type `REVENIRE` (Romanian for "rollback"); anything else cancels ("Revenirea a fost anulată. Nu am schimbat nimic." means "The rollback was cancelled. I changed nothing."). `sudo ./manage.sh rollback --yes` skips the question (for repeating after exit 3).

What it does: stops the app, puts the old `APP_VERSION` back in `.env`, restores the database and the files from the copy, starts the app and waits for a good state. At the end: "Am revenit la versiunea …. Aplicația rulează." ("I went back to version …. The app is running.") The copy stays on the server.

The same `rollback` also finishes an interrupted update (the `.update-state` file with `STATE=running`): until then `update` refuses ("O actualizare anterioară … a fost întreruptă", "A previous update … was interrupted") and `manage.sh domain` or starting the app ask for `rollback` first. If `rollback` fails, it can be repeated.

When `rollback` refuses:

- "Nu există nicio actualizare de anulat." ("There is no update to undo."): there is no `.update-state`; either no update was made, or the rollback was already done.
- "… s-a oprit înainte să fi schimbat ceva … nu este nimic de anulat." ("… stopped before it changed anything … there is nothing to undo."): the last update failed before it touched the data (the `unchanged` state). See exit 3, the second case.
- "Copia … nu mai există pe server" ("The copy … no longer exists on the server"): the copy was deleted and `rollback` can no longer go back by itself. See which copies you have with `sudo ./manage.sh backup list`, then, **in this order**:
  1. Put the old version in `.env`: `sudo nano /opt/church-app/deploy/.env` and change the `APP_VERSION=` line to `APP_VERSION=<old version>` (the version from the message, after `APP_VERSION=`). Do not restart anything yet.
  2. Restore a copy made on the old version or an older one: `sudo ./manage.sh restore <copy>` ([Backups and restore](backup-restore.md)). The restore starts the version written in `.env` and runs its migrations, so no other restart is needed. A copy made on the new version is refused ("Copia a fost făcută cu versiunea …", "The copy was made with version …").

  The order matters: if you restore first, the new version starts and brings the restored data to its schema, and the old version would then start on top of a newer schema. If the restore is cancelled or stops without changing the data, the data is still that of the new version: put the new version back in `.env`, then `sudo docker compose -p church-app up -d` (the stopped restore may already have started the app on the old version: "Datele de acum nu au fost schimbate și aplicația a fost pornită din nou. .env nu a fost schimbat." means "The current data was not changed and the app was started again. .env was not changed."), and ask the provider for help.

To remember: after a successful update you can go back only once, to the immediately previous version. A second update deletes the first one's copy, and the script says: "Revenirea la versiunea de dinaintea actualizării precedente (…) nu mai este posibilă." ("Going back to the version from before the previous update (…) is no longer possible.")

## Old images

Each version adds its own images (`<registry>/church-app-backend:<version>` and `<registry>/church-app-frontend:<version>`; on a source installation the registry is `local`), and `update` does not delete them. Over time they take up a lot of space, and `update` may refuse for space ("Nu este destul spațiu pe disc pentru actualizare", "There is not enough disk space for the update"). Keep the version installed now and the previous one (the one `rollback` goes to). The image names do not depend on the project name, and the commands below assume **a single installation per server**: on a server with several installations they would delete the other ones' rollback image. There, do not run the cleanup, or also keep the `APP_VERSION` and `FROM` of every installation.

First see what would be deleted. The command reads the installed version from `APP_VERSION` and the previous one from `FROM` in `.update-state` (neither is secret) and shows the app's images with other tags:

```
cd /opt/church-app/deploy
NOW="$(sudo sed -n 's/^APP_VERSION=//p' .env | head -n 1)"
PREV="$(sudo sed -n 's/^FROM=//p' .update-state 2>/dev/null | head -n 1)"
echo "Se păstrează: ${NOW} ${PREV}"
sudo docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '/church-app-(backend|frontend):' | grep -v -e ":${NOW}\$" -e ":${PREV:-nimic-de-pastrat}\$"
```

If the list shows only old images you want to delete, the same command ends with `xargs`. If `PREV` is empty (there is no `.update-state`, for example after a `rollback`), we do not know the previous version: delete only what you recognize from the list, not everything.

```
sudo docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '/church-app-(backend|frontend):' | grep -v -e ":${NOW}\$" -e ":${PREV:-nimic-de-pastrat}\$" | xargs -r sudo docker image rm
```

`docker image rm` refuses an image used by a container by itself, so it does not break what is running. The `postgres` and `caddy` images are not in the list (they do not have `church-app-` in their name) and stay. Do not use `docker system prune` or `docker volume prune`: they can delete the volumes holding the church's data.

## In short

- Download the new release archive, then `sudo ./manage.sh update`.
- Exit 0: done. 1 or 2: nothing broken, read the message and repeat. 3: read the message, there are two cases.
- After an update with problems: `sudo ./manage.sh rollback`. The data from after the update is lost.
- Troubleshooting: [When something goes wrong](troubleshooting.md).

## What has not been proven yet

- Updating on a real server on the internet (with images from a real registry): not proven yet; the scripts were tried with a local registry and automated tests.
- The commands for old images above: written from the image names in `compose.yml` and `lib.sh`, not run on a server with several versions: not proven yet.
