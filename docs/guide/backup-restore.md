# Backups and restore

A guide for the developer who administers the server. The `manage.sh` commands are run from `/opt/church-app/deploy`, with `sudo`, as in [Install on a Hetzner server](install-hetzner.md). The commands use `-p church-app`, the default Compose project name. The guide assumes a single installation per server. On Coolify none of this applies: see [deploy/COOLIFY.md](../../deploy/COOLIFY.md), section 10.

## What a backup contains

An archive `chapp-backup-<date>T<time>Z-<code>.tar.gz` contains the database, the uploaded files (`uploads`), a manifest with the app version, and the secrets (`secrets.env`: the keys that sign sessions and encrypt saved passwords, the notification keys). The archive is made inside the `backend` container and sits in the server's Docker volume `backups` (in `church-app_backups`, if the project is named `church-app`).

**The archive contains secrets in clear text.** Treat it like a password: do not send it by email or chat, do not put it in a public place, keep it in a place with limited access (see [below](#copying-off-the-server)).

## The `backup` commands

```
sudo ./manage.sh backup run
sudo ./manage.sh backup list
sudo ./manage.sh backup schedule 03:00
sudo ./manage.sh backup unschedule
```

- `backup run` (or just `backup`): makes a copy now. It requires `backend` to be running ("Serverul aplicației nu rulează. Porniți-l și încercați din nou." means "The app server is not running. Start it and try again."). At the end: "Copia … a fost creată pe acest server." ("The copy … was created on this server."), and without S3 also the warning "copia este doar pe acest server" ("the copy is only on this server").
- `backup list`: shows the copies on the server (newest first) and, if S3 is configured, those in the bucket. It also works with the app stopped. If the bucket cannot be read: "Atenție: lista din S3 nu a putut fi citită. Verificați BACKUP_S3_* din .env și conexiunea la internet." ("Warning: the S3 list could not be read. Check BACKUP_S3_* in .env and the internet connection."), then the reason given by rclone, with the keys replaced by `***`.
- `backup schedule [HH:MM]`: schedules a daily copy at the given time (default 03:00, server time). It writes `/etc/cron.d/church-app-backup`; it needs `cron` (on a minimal Debian: `sudo apt install -y cron`) and `sudo`. The log is `/var/log/church-app-backup.log`, each line with the date and time. Run again with a different time, it replaces the schedule. <!-- SCHEDULE-LIMIT --> Each Compose project has its own schedule: the cron line carries `CHURCH_PROJECT`, and a project with a name other than `church-app` has the file `/etc/cron.d/church-app-backup-<name>` and the log `/var/log/church-app-backup-<name>.log`, so two installations do not replace each other's schedule, and `backup unschedule` deletes only its own project's. <!-- /SCHEDULE-LIMIT --> The time must be written `HH:MM`, otherwise: "Ora trebuie scrisă HH:MM, de exemplu 03:00." ("The time must be written HH:MM, for example 03:00.")
- `backup unschedule`: deletes the schedule. Existing copies stay.

A copy does not start if another is already running, and the message says why:

- another `manage.sh` command is running (for example the scheduled copy or an `update`): "Altă operație rulează deja pe acest server. Așteptați să se termine și încercați din nou." ("Another operation is already running on this server. Wait for it to finish and try again.")
- a copy started from the app (for example the "Copii de siguranță" (Backups) step in the wizard) still holds the database: "O altă copie de siguranță rulează chiar acum (din asistent sau din aplicație). Nu am făcut o copie nouă. Așteptați câteva minute și încercați din nou." ("Another backup is running right now (from the wizard or from the app). I did not make a new copy. Wait a few minutes and try again.")

In both cases no copy is made: wait and repeat. If a copy fails for another reason, the message is "Copia de siguranță a eșuat. Verificați jurnalele serverului: docker compose -p church-app logs backend (în /opt/church-app/deploy)" ("The backup failed. Check the server logs: … (in /opt/church-app/deploy)"), with the lines received from the server above it. The last lines of the log, from `/opt/church-app/deploy`: `sudo docker compose -p church-app logs backend --tail 100`.

### How many copies are kept

`BACKUP_KEEP` in `.env` (default 7) is the number of archives kept, both on the server and in the bucket: after each copy, the oldest ones beyond the number are deleted. A whole number from 1 up; anything else means 7. The `manage.sh` commands read `.env` on every run; after editing it, restarting the app (`sudo docker compose -p church-app up -d`) makes the server use the new values as well.

The `chapp-preupdate-*` copies (made by `update`, before the update) are **not deleted** by the automatic cleanup: only a successful update deletes them, and it keeps its own. If an update fails or is undone with `rollback`, the copy stays on the server and takes up space; after you have checked that the app works, you can keep it as an archive. Never delete the copy named in `BACKUP=` in `deploy/.update-state` (check with `sudo grep '^BACKUP=' /opt/church-app/deploy/.update-state`): `rollback` needs it.

## Off-server copy (S3)

Without S3, the copies are lost along with the server. Any S3-compatible storage works (a bucket at an object storage provider, MinIO). In `.env` fill in **all four** variables, or none:

| Variable | What it is |
| --- | --- |
| `BACKUP_S3_ENDPOINT` | the address of the provider's S3 service |
| `BACKUP_S3_BUCKET` | the bucket name, created beforehand |
| `BACKUP_S3_ACCESS_KEY` | the access key |
| `BACKUP_S3_SECRET_KEY` | the secret key |
| `BACKUP_S3_REGION` | optional; only some providers require it (for example `eu-central-1`) |

If one of the first four is missing, `backup run` stops: "Setarea … lipsește din .env. Completați toate cele patru setări BACKUP_S3_* sau ștergeți-le pe toate." ("The setting … is missing from .env. Fill in all four BACKUP_S3_* settings or delete them all.") Edit `.env` with `sudo` (the file is mode 600, owned by the administrator) and do not put the keys in commands or in the history.

The upload uses a pinned `rclone` image (`rclone/rclone:1.68.2`) in a temporary container, which reads the archive directly from the volume (no copy on disk) and receives the keys through the environment, not through arguments. The copies land in `church-app-backups/` in the bucket. The key should only be able to write, list and delete objects in that bucket. If the upload fails, the command exits with an error, the copy stays on the server, and rclone shows the reason (the keys are replaced with `***`). A problem cleaning up old copies in the bucket is only a warning.

The S3 upload is **not proven yet on a real S3**. It has only been tried with automated tests and assumes the rclone image runs as root (so it can read the archive, which belongs to user 1001, mode 600). If the first upload fails with "Permission denied", tell the app provider.

Check after configuring: `sudo ./manage.sh backup run`, then `sudo ./manage.sh backup list` must show the archive in the "În S3" ("In S3") section as well. An off-server copy is not proven until you have done this check and a trial restore.

## Copying off the server

If you do not use S3, copy the archive somewhere else periodically. The file in the volume belongs to user 1001, mode 600, so an ordinary user cannot read it. A way that does not require you to dig through the Docker directories: read the file through a temporary container and write it to a user of yours:

```
cd /opt/church-app/deploy
sudo ./manage.sh backup list
(umask 077 && sudo docker compose -p church-app run --rm --no-deps -T --entrypoint cat backend /app/backups/install/<copy-name> > ~/<copy-name>)
ls -l ~/<copy-name>
tar -tzf ~/<copy-name> | head -n 5
```

`<copy-name>` is the exact name from the list (for example `chapp-backup-20261106T030000Z-a1b2c3.tar.gz`). A wrong name leaves an empty file, which looks like a success: `ls -l` must show a size other than 0, and `tar -tzf` must list `database.dump`; otherwise delete the file and repeat. `~` is the home folder of the user you are logged in as; on a server where you work as `root` (as in the Hetzner guide) it is `/root`. Then, from your computer (`<user>` is `root` in that case):

```
scp <user>@203.0.113.10:<copy-name> .
```

After copying, delete the file from the server (`rm ~/<copy-name>`); the original stays in the volume.

Where to keep it: a private place, not a code repository, not a drive shared with the whole church. Because the archive contains the app's keys, whoever has it can read the saved passwords (for example the email one) and can restore the data. An encrypted external drive or a password manager with attachments are suitable; a publicly synced folder is not. Also keep a separately saved `.env`, in the same way: the database does not open without the `DB_PASSWORD` in it (see [When something goes wrong](troubleshooting.md)).

## Restoring on the same server

`manage.sh restore` **replaces all current data** (the database and the uploaded files) with the data from the copy. The argument is the name of a copy on the server (from `backup list`) or the path of a file on the server:

```
sudo ./manage.sh restore chapp-backup-20261106T030000Z-a1b2c3.tar.gz
```

The command reads and checks the archive (if it is damaged or not a valid copy, it stops: "Nu am schimbat nimic." means "I changed nothing."), shows the copy's date and version, then asks you to type `RESTAURARE` (Romanian for "restore"). With `--yes` it skips the question. Then:

1. It makes a **backup of the current data** (a new `chapp-backup-*`, "rămâne pe server" meaning "stays on the server") and, if it cannot, it stops without changing anything. `--no-safety-copy` skips it (use it only if the current database is broken and you know what you are doing).
2. It stops `backend` and `frontend`, puts in the database and the files from the copy, puts the secrets from the copy into `.env` (the old `.env` stays as `.env.before-restore`), starts the app and waits for a good state. At the end: "Restaurarea s-a terminat. Aplicația rulează." ("The restore is finished. The app is running.")

Rules to remember:

- The copy must have been made with the same version of the app or an older one: if it is newer than the installed one, the command refuses ("Instalați mai întâi versiunea …" meaning "Install version … first"). An older copy is restored, and the migrations run at startup.
- The restore does not change the app version (that is what `rollback` is for, see [Update and rollback](update-rollback.md)) nor the Caddy configuration. If the domain in the copy differs from the current one, the script shows it and says: "setați-l din nou cu: manage.sh domain set …" ("set it again with: manage.sh domain set …").
- If the database was restored but the files were not, the app stays stopped (mixed state) and the script says where the previous files are (`.restore-old` in the `uploads` volume) and how to go back: `manage.sh restore <backup of the current data>`. It is safe to repeat.
- The restore **does not refuse** when an unfinished update remains (`.update-state` with `STATE=running`): it warns and continues. After putting in the data from the copy, it sets the unfinished update aside by itself (see the after-restore step below), because `rollback` would put the pre-update copy on top of the data just restored. So: if you want back the version and data from before the update, **finish the unfinished update first** with `sudo ./manage.sh rollback`, and only then restore. After a restore, **do not run `rollback`**.
- The working folder is `deploy/.work`, on disk (not in `/tmp`), and it is deleted after use. The space is not checked beforehand. However, if the backup of the current data fails and the disk has less free than twice the archive size plus 1 GB, the script stops without changing anything and says the space is too small: free up space (`df -h`) and repeat. So leave at least that much free before a restore.

<!-- AFTER-RESTORE -->
**After a restore with an unfinished update.** You have nothing to move: as soon as the data from the copy has been put in, the restore renames `.update-state` to `.update-state.after-restore` by itself (the file stays, for checks) and prints: "Actualizarea neterminată a fost lăsată deoparte: .update-state a fost redenumit .update-state.after-restore. Comanda manage.sh rollback nu mai este oferită, pentru că ar pune peste datele restaurate copia de dinainte de actualizare." (The unfinished update was set aside: `.update-state` was renamed to `.update-state.after-restore`. The `manage.sh rollback` command is no longer offered, because it would put the pre-update copy on top of the restored data.) This happens even if the app then does not reach a good state. From then on `update` and `domain` no longer ask for `rollback`, and `rollback` answers "Nu există nicio actualizare de anulat." ("There is no update to undo.") Only check the version in `.env` (the command shows only this line, no secrets):

```
sudo grep '^APP_VERSION=' /opt/church-app/deploy/.env
```

If it is still the old version, and you want the new version, repeat `sudo ./manage.sh update`. If the restore printed "Atenție: nu am putut redenumi …" ("Warning: I could not rename …"), run the `sudo mv` command from the message and do not run `rollback`. Do the same if the restore was done with an older version of the scripts, which did not rename the file: `sudo mv /opt/church-app/deploy/.update-state /opt/church-app/deploy/.update-state.after-restore`.
<!-- /AFTER-RESTORE -->

## Restoring on a new server

For a lost or moved server:

1. Install the app on the new server, as in [Install on a Hetzner server](install-hetzner.md) or [Install on any other server](install-any-server.md), the **same version** as the copy or newer. The installation creates `.env` with new keys and an empty database.
2. Bring the archive to the server, readable by `sudo`: for example `scp` from your computer into a folder of yours. If the only copy is in S3, see [The archive from S3](#the-archive-from-s3) below; `manage.sh` has no download command.
3. Restore from the file, from `/opt/church-app/deploy`:

```
sudo ./manage.sh restore ~/chapp-backup-20261106T030000Z-a1b2c3.tar.gz
```

The restore replaces the empty database with the one from the copy and fills `.env` with the secrets from it (the encryption key for saved passwords, the certificate secret, the notification keys), so the saved passwords can be read again.

4. If the new server must answer on the church's domain, set it: `sudo ./manage.sh domain set app.exemplu.ro` (after DNS leads to the new server). Passkeys are tied to the address.
5. Put back what is not in the archive: the `BACKUP_S3_*` settings in `/opt/church-app/deploy/.env` and the schedule (`sudo ./manage.sh backup schedule 03:00`). Then `sudo ./manage.sh backup run` and `sudo ./manage.sh backup list` must show the new copy, in the "În S3" ("In S3") section as well.
6. After "Restaurarea s-a terminat. Aplicația rulează." and after checking, delete the local copy of the archive, which contains secrets in clear text (the original stays in S3 or on your computer): for example `sudo rm -f /root/restore-download/<copy-name>` and `sudo rmdir /root/restore-download`, or the file copied with `scp` (for example `rm -f ~/<copy-name>`).
7. Check: log in, open a few records and uploaded files.

Restoring on a new server is **not proven yet on a real server** (it was checked with automated tests and in a local rehearsal).

### The archive from S3

The simplest: download the archive from the S3 provider's web console to your computer and copy it to the server with `scp`. Directly on the server, with the same rclone image the copies use (**not proven yet on a real S3**), the keys sit in a private file, mode 600, deleted right afterwards, not in commands:

```
sudo install -m 600 /dev/null /root/rclone-s3.env
sudo nano /root/rclone-s3.env
```

In the file write, with the `BACKUP_S3_*` values of the lost server (`RCLONE_CONFIG_S3_REGION=<region>` only if the provider requires it):

```
RCLONE_CONFIG_S3_TYPE=s3
RCLONE_CONFIG_S3_PROVIDER=Other
RCLONE_CONFIG_S3_ENDPOINT=<service-address>
RCLONE_CONFIG_S3_ACCESS_KEY_ID=<access-key>
RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=<secret-key>
RCLONE_CONFIG_S3_NO_CHECK_BUCKET=true
```

Then see the list of copies, download the chosen one into a private folder and delete the file with keys (`<bucket>` is the bucket name):

```
sudo docker run --rm --env-file /root/rclone-s3.env rclone/rclone:1.68.2 lsf s3:<bucket>/church-app-backups
sudo install -d -m 700 /root/restore-download
sudo docker run --rm --env-file /root/rclone-s3.env -v /root/restore-download:/data rclone/rclone:1.68.2 copyto s3:<bucket>/church-app-backups/<copy-name> /data/<copy-name>
sudo rm -f /root/rclone-s3.env
sudo ls -l /root/restore-download
sudo tar -tzf /root/restore-download/<copy-name> | head -n 5
```

The size must be other than 0, and `tar -tzf` must list `database.dump`. Delete `/root/rclone-s3.env` even if a step failed. Then restore with `sudo ./manage.sh restore /root/restore-download/<copy-name>` (step 3).

## What `restore-secrets.sh` does

`deploy/restore-secrets.sh` is not run on its own: it is the part of `restore.sh` that handles the secrets. It reads `secrets.env` from the archive as data (it does not execute it), picks only the known settings (the email encryption key, the certificate secret, `SMTP_*`, `SMSO_*`, `TWILIO_*`, `REDIS_URL`, `JWT_*`, `VAPID_*`; `DB_*` are never replaced), writes them in a safe form and **fills them into an existing `.env`**: it saves the old file as `.env.before-restore` (mode 600), replaces the values with the same name and leaves the other lines unchanged. It does not create a `.env`. If a value cannot be written safely, the restore stops before any change, with a message. If the archive has no secrets, `.env` stays unchanged, and the saved passwords can only be read if the encryption key is the same.

A lost `.env` is not rebuilt with `restore`: if the database exists but `.env` is missing, `install.sh` refuses; see [When something goes wrong](troubleshooting.md#a-database-volume-without-env).

## What has not been proven yet

- The S3 upload on a real S3, downloading an archive from S3 onto a new server, and the assumption that the rclone image runs as root: not proven yet.
- Restoring on a new server, end to end, on a real server: not proven yet.
- Scheduling with `cron` on a real server, over several days: not proven yet.
