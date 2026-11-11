# Backup and restore

Part of the [operator reference](OPERATOR.md). Read its safety rules first. People guide: [backup-restore.md](../backup-restore.md).

## Backup

An archive `chapp-backup-<YYYYMMDD>T<HHMMSS>Z-<id>.tar.gz` holds `database.dump` (pg_dump, custom format), `uploads/`, `manifest.json` (app version, last migration, time) and `secrets.env` (the encryption, signing and push keys, `DB_USER`, `DB_PASSWORD`, the SMTP/SMS credentials). **It holds secrets in plain text.** It is made inside the backend container and stays in the `church-app_backups` volume at `/app/backups/install`, owned by uid 1001, mode 600. `update` makes `chapp-preupdate-*` archives with the same contents.

### Commands

```
cd /opt/church-app/deploy
sudo ./manage.sh backup run
sudo ./manage.sh backup list
sudo ./manage.sh backup schedule 03:00
sudo ./manage.sh backup unschedule
```

- `backup run` (also plain `backup`): takes the lock, reads `.env`, checks the S3 settings, needs a running `backend` („Serverul aplicației nu rulează. Porniți-l și încercați din nou.”). Expected: „Pornesc copia de siguranță...”, „Copia chapp-backup-… a fost creată pe acest server.”, then either the S3 lines or „Atenție: copia este doar pe acest server. Dacă serverul se pierde, se pierde și copia. Pentru o copie în afara serverului completați BACKUP_S3_* în .env.” After the archive is made, the backend removes the `chapp-backup-*` archives beyond `BACKUP_KEEP` (default 7, newest kept; a value that is not a whole number from 1 up means 7). `chapp-preupdate-*` archives are never removed by this.
- `backup list`: no lock; works with the app stopped (a throwaway container reads the volume). „Pe acest server:” then names, newest first; with S3, „În S3 (bucket …):” and the bucket's names. A bucket that cannot be read: „Atenție: lista din S3 nu a putut fi citită. Verificați BACKUP_S3_* din .env și conexiunea la internet.”, then rclone's reason indented, with the keys and any `user:password@` inside an address replaced by `***` (rclone's raw lines are never shown); exit 0, the server list is still printed.
- `backup schedule [HH:MM]`: default `03:00`, server time. Writes `/etc/cron.d/church-app-backup` (root, mode 644) with the line `<m> <h> * * * root CHURCH_PROJECT=church-app /opt/church-app/deploy/manage.sh backup run --cron >> /var/log/church-app-backup.log 2>&1`; running it again replaces it. Under `CHURCH_PROJECT=<p>` the file is `/etc/cron.d/church-app-backup-<p>` and the log `/var/log/church-app-backup-<p>.log`, so two projects never overwrite each other's schedule; `<p>` must be lower-case letters, digits, `-` and `_` („Numele proiectului CHURCH_PROJECT=… nu poate fi folosit în programare: …”, nothing written). Expected: „Copia de siguranță este programată zilnic la 03:00. Jurnal: /var/log/church-app-backup.log” and, without S3, „Atenție: copiile rămân doar pe acest server. …”. This is persistent server configuration: confirm the time with the human.
- `backup unschedule`: removes only the schedule file of its own project. Under a project other than `church-app`, `schedule` and `unschedule` also report an old `/etc/cron.d/church-app-backup` whose line has no `CHURCH_PROJECT=` (written before schedules were per project): „Atenție: programarea veche /etc/cron.d/church-app-backup nu poartă CHURCH_PROJECT, deci rulează pentru proiectul church-app, nu pentru …. Dacă pe acest server nu există o instalare church-app, ștergeți-o cu: sudo rm /etc/cron.d/church-app-backup”; the file is left in place, the human decides. „Programarea copiilor de siguranță a fost oprită.” or „Nu există nicio programare de oprit.” Archives stay.

A scheduled run that finds the lock taken (for example a long `update`) writes „Altă operație rulează deja pe acest server. …” in the log and makes no archive that day; it is not retried. A backup started from the app (the wizard's backup step) holds a second lock, in the database: then `backup run` gets exit 75 from the backend and prints „O altă copie de siguranță rulează chiar acum (din asistent sau din aplicație). Nu am făcut o copie nouă. Așteptați câteva minute și încercați din nou.” (exit 1, no archive; wait and run it again). Any other failure: the backend's own lines (with the time in a scheduled run), then „Copia de siguranță a eșuat. Verificați jurnalele serverului: docker compose -p church-app logs backend (în /opt/church-app/deploy)” (exit 1); read `sudo docker compose -p church-app logs backend --tail 100`. After a long operation in the night, check the log: `sudo tail -n 20 /var/log/church-app-backup.log` (it holds names and messages, no secrets).

**Before a restore of an old archive, do not run `backup run`.** Its retention may remove the oldest `chapp-backup-*`, which may be the one the human wants. `restore` makes its own safety copy without retention.

### S3 copy outside the server

All four of `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY` in `.env`, or none; `BACKUP_S3_REGION` is optional. The human edits `.env` (`sudo nano /opt/church-app/deploy/.env`) and types the keys; never put them in a command. Missing one: „Setarea … lipsește din .env. Completați toate cele patru setări BACKUP_S3_* sau ștergeți-le pe toate.” (exit 1, before any archive).

The upload runs `rclone/rclone:1.68.2` (`RCLONE_IMAGE`) in a throwaway container that mounts `church-app_backups` read-only and gets the keys through its environment. Objects go to `church-app-backups/` in the bucket, which must exist. Then the bucket is pruned to `BACKUP_KEEP` too (the new archive is never removed). Expected: „Copia … a fost încărcată în S3 (bucket …).” and maybe „Copie veche ștearsă din S3: …”. A failed upload: „Încărcarea în S3 a eșuat. Copia … rămâne pe acest server. Verificați BACKUP_S3_* din .env și conexiunea la internet.”, then „Răspuns de la rclone:” and rclone's lines with the keys replaced by `***`; exit 1, the archive stays on the server. A failed bucket listing or deletion is only a warning („Atenție: lista din S3 nu a putut fi citită, copiile vechi nu au fost curățate.”). Not proven yet on a real S3; a „Permission denied” on the first upload means the rclone image does not run as root: tell the human, who tells the vendor.

After configuring: `sudo ./manage.sh backup run`, then `sudo ./manage.sh backup list` must show the archive under „În S3”.

### Copy an archive off the server (without S3)

The archive is uid 1001, mode 600, so a plain user cannot read it. Through a throwaway container, to the human's home folder:

```
cd /opt/church-app/deploy
(umask 077 && sudo docker compose -p church-app run --rm --no-deps -T --entrypoint cat backend /app/backups/install/<archive-name> > ~/<archive-name>)
ls -l ~/<archive-name>
tar -tzf ~/<archive-name> | head -n 5
```

A wrong name leaves an empty file that looks like success: the size must not be 0 and the listing must show `database.dump`. The human then copies it with `scp` from their own computer to a private, encrypted place, and removes `~/<archive-name>` from the server. A copy of `.env` belongs in the same private place (the database does not open without its `DB_PASSWORD`). Never send an archive by email or chat.

### Exit codes of manage.sh backup

- `0`: archive made (and uploaded when S3 is set), or the list, schedule or unschedule done.
- `1`: failed: operation lock taken („Altă operație rulează deja pe acest server. …”), backend not running, S3 settings incomplete, a backup from the app holds the database lock („O altă copie de siguranță rulează chiar acum (din asistent sau din aplicație). Nu am făcut o copie nouă. Așteptați câteva minute și încercați din nou.”: wait and repeat), the archive failed for another reason (the backend's lines, then „Copia de siguranță a eșuat. Verificați jurnalele serverului: docker compose -p church-app logs backend (în /opt/church-app/deploy)”; read that log), an unexpected answer („Copia de siguranță a eșuat: răspuns neașteptat de la server.”), the upload failed (the archive stays), a bad time („Ora trebuie scrisă HH:MM, de exemplu 03:00.”), no cron („Programarea are nevoie de cron, care nu este instalat pe acest server.”: `sudo apt install -y cron`), or a usage error („Folosire: manage.sh backup [run | schedule [HH:MM] | unschedule | list]”).

## Restore

`manage.sh restore <name or file>` **replaces all current data** (database and uploaded files) with the archive's. The argument is a name from `backup list` or a path to a file on the server. It never changes the app version (that is `rollback`) nor Caddy's config.

### Preconditions

```
cd /opt/church-app/deploy
sudo grep -E '^(STATE|FROM|TO|BACKUP)=' .update-state 2>/dev/null || echo "no .update-state"
sudo grep '^APP_VERSION=' .env
sudo ./manage.sh backup list
df -h
```

- The human chooses the archive and confirms that everything saved since it is lost.
- `STATE=running`: restore does not refuse, it only warns („Atenție: o actualizare nu s-a terminat (vezi …/.update-state). … Dacă restaurarea reușește, .update-state este redenumit .update-state.after-restore și manage.sh rollback nu mai este oferit.”). Tell the human: the right order is `rollback` first, then `restore`. If they restore anyway, the restore sets the record aside itself (see the after-restore step below); never `rollback` afterwards.
- The archive's version must be the installed one or older; a newer one is refused before anything changes.
- Free space: not checked beforehand. When the safety copy fails and less than twice the archive's size plus 1 GB is free, restore stops with „Nu am putut face copia de siguranță a datelor de acum: spațiul liber pe disc este prea mic (sunt … MB, trebuie cel puțin … MB). Nu am schimbat nimic. …”; so check `df -h` for at least that much before.
- Do not run `backup run` first (see [Backup](#backup)).

### Command

After the human's yes:

```
sudo ./manage.sh restore chapp-backup-20261106T030000Z-a1b2c3.tar.gz --yes
sudo ./manage.sh restore ~/chapp-backup-20261106T030000Z-a1b2c3.tar.gz --yes
```

Without `--yes` it asks „Scrieți RESTAURARE pentru a continua:”. `--no-safety-copy` skips the safety copy; only the human decides it, and only when the current database cannot be copied. Long operation: see the detach advice in [OPERATOR.md](OPERATOR.md#scope-and-safety-rules).

What it does: lock; reads `.env`; copies a named archive out of the volume to `deploy/.work` (a file path is read in place); checks the whole archive (`database.dump` present; no absolute or `..` paths; no links, devices or pipes; no `.restore-*` folders); extracts it; checks the version; plans the secrets (refuses values it cannot write safely); confirms; starts `postgres`; checks that this PostgreSQL can read the dump; makes the safety copy (a new `chapp-backup-*`, no retention); stops `backend` and `frontend`; stages the uploads in `.restore-staging`; replaces the database in one transaction (schema `public` dropped and rebuilt); swaps the uploads (old ones to `.restore-old`, removed at the end); writes the archive's secrets into `.env` (old file kept as `.env.before-restore`; `DB_*` never replaced; only `EMAIL_SETTINGS_ENCRYPTION_KEY`, `PUBLIC_CERTIFICATE_VERIFICATION_SECRET`, `SMTP_USER`, `SMTP_PASSWORD`, `SMSO_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `REDIS_URL`, `JWT_*`, `VAPID_*`); recreates `backend` and `frontend`; waits up to 180 s. Migrations run at start when the archive is older.

### Expected output

„Copia: <createdAt> (versiunea <v>)”, „Datele de acum au fost salvate în copia chapp-backup-… (rămâne pe server).”, „Secretele din copie au fost puse în .env; fișierul vechi este în .env.before-restore.”, „Restaurarea s-a terminat. Aplicația rulează.” Possibly also: „Copia este de la versiunea …; versiunea instalată este …. La pornire, migrările bazei de date vor rula.”; „Atenție: copia nu conține secrete. …”; „Atenție: setarea … din copie nu este un secret cunoscut și este ignorată.”; and „Domeniul din copie este app.exemplu.ro. Restaurarea nu schimbă configurarea serverului web (Caddy), care păstrează domeniul de acum. …” (then the saved domain in the database may differ from what Caddy serves: show it to the human; `domain set` only after the DNS check).

After: `sudo docker compose -p church-app ps`, `sudo ./manage.sh domain show`, and the human signs in and opens a few records and files.

### Exit codes of manage.sh restore

- `0`: restored, app running.
- `1`: read the message. Before any change, ending in „Nu am schimbat nimic.”: archive not found („Copia … nu a fost găsită pe acest server. Vedeți lista cu: manage.sh backup list”), not valid („Fișierul … nu este o copie de siguranță validă sau este deteriorat.”), newer version („Copia a fost făcută cu versiunea …, iar pe acest server este instalată versiunea …. …”), unreadable dump („Baza de date a serverului nu poate citi această copie …”), a secret that cannot be written, cancelled, safety copy failed (another backup running; not enough space; other cause). After the stop, three cases: data unchanged („Datele de acum nu au fost schimbate și aplicația a fost pornită din nou. .env nu a fost schimbat.”); **mixed state** („Aplicația rămâne oprită, pentru că datele sunt într-o stare mixtă: …”: stop and ask; the way back is `manage.sh restore <safety copy>` or the same restore again after the cause is fixed; never delete `.restore-old`); data restored but `.env` not updated, or the app not healthy („Datele au fost restaurate, dar …”): fix the cause; repeating the same restore is safe.
- `130` or `143`: interrupted (Ctrl+C or TERM). The work folder is removed. The app may be stopped: run the status check and ask; repeating the same restore is safe.

### After-restore step

When `.update-state` says `STATE=running`, `restore` renames it to `.update-state.after-restore` itself, as soon as the archive's database and files are in place (also when the app then does not get healthy). It prints „Actualizarea neterminată a fost lăsată deoparte: .update-state a fost redenumit .update-state.after-restore. Comanda manage.sh rollback nu mai este oferită, pentru că ar pune peste datele restaurate copia de dinainte de actualizare. Verificați doar versiunea din .env: sudo grep '^APP_VERSION=' …/.env”. From then on `update`, `install.sh` and `domain` no longer point at `rollback`, and `rollback` answers „Nu există nicio actualizare de anulat.” Never `rollback` after a restore. The only check left:

```
sudo grep '^APP_VERSION=' /opt/church-app/deploy/.env
```

If `APP_VERSION` is still the old version and the human wants the new one, run `update` again. If the restore printed „Atenție: nu am putut redenumi …” instead, or ran with older scripts that did not rename it (`STATE=running` is still there after the restore), the human's yes, then the `sudo mv` the message shows: `sudo mv /opt/church-app/deploy/.update-state /opt/church-app/deploy/.update-state.after-restore`.

### Restore on a new server

1. Install the **same version** as the archive, or newer ([install.md](install.md#install)). That makes a fresh `.env` and an empty database. The wizard need not be finished.
2. Bring the archive to the server, readable by `sudo`: the human copies it with `scp` from their computer, or, when the only copy is in S3, it is downloaded as in [Archive from S3](#archive-from-s3). `manage.sh` has no download command; never improvise an `rclone` or `aws` command with keys in its arguments.
3. After the human's yes: `sudo ./manage.sh restore /root/restore-download/<archive-name> --yes` (or the path where `scp` put it). The archive's secrets replace the fresh ones (saved email passwords become readable again); `DB_*` stay the new server's.
4. Domain: after the DNS record points at the new server, `sudo ./manage.sh domain set app.exemplu.ro --yes` (after asking).
5. Set up again what the archive does not carry: the `BACKUP_S3_*` settings in `.env` (the human types them) and the schedule (`sudo ./manage.sh backup schedule 03:00`, the time confirmed by the human). Then `sudo ./manage.sh backup run` and `sudo ./manage.sh backup list` must show the new archive, under „În S3” too.
6. After „Restaurarea s-a terminat. Aplicația rulează.” and the human's check, delete the local copy of the archive, which holds secrets in plain text (the original stays in S3 or on the human's computer; the restored data are in the volumes): `sudo rm -f /root/restore-download/<archive-name>` and `sudo rmdir /root/restore-download` (or the file `scp` copied, for example `rm -f ~/<archive-name>`), after the human's yes.
7. The human checks sign-in, records and files. Not proven yet end to end on a real server.

A lost `.env` with an existing database volume cannot be fixed with `restore` (it needs `.env` and never replaces `DB_*`): see [troubleshooting.md](troubleshooting.md).

### Archive from S3

Not proven yet: never run against a real S3. The keys go into an env file of mode 600 that the human fills in and that is deleted right after; they never appear in an argument. The human creates and edits the file (the values are the same as `BACKUP_S3_*` of the lost server):

```
sudo install -m 600 /dev/null /root/rclone-s3.env
sudo nano /root/rclone-s3.env
```

Its lines, values typed by the human (`RCLONE_CONFIG_S3_REGION=<region>` only when the provider needs it):

```
RCLONE_CONFIG_S3_TYPE=s3
RCLONE_CONFIG_S3_PROVIDER=Other
RCLONE_CONFIG_S3_ENDPOINT=<endpoint>
RCLONE_CONFIG_S3_ACCESS_KEY_ID=<access key>
RCLONE_CONFIG_S3_SECRET_ACCESS_KEY=<secret key>
RCLONE_CONFIG_S3_NO_CHECK_BUCKET=true
```

Then list the archives, and download the one the human chooses into a private folder (`<bucket>` is the bucket's name):

```
sudo docker run --rm --env-file /root/rclone-s3.env rclone/rclone:1.68.2 lsf s3:<bucket>/church-app-backups
sudo install -d -m 700 /root/restore-download
sudo docker run --rm --env-file /root/rclone-s3.env -v /root/restore-download:/data rclone/rclone:1.68.2 copyto s3:<bucket>/church-app-backups/<archive-name> /data/<archive-name>
sudo rm -f /root/rclone-s3.env
sudo ls -l /root/restore-download
sudo tar -tzf /root/restore-download/<archive-name> | head -n 5
```

The size must not be 0 and the listing must show `database.dump`. Remove `/root/rclone-s3.env` even when a step failed. If rclone's error lines appear, summarise them; do not repeat them word for word. Another way, without rclone: the human downloads the archive from the provider's web console to their computer and copies it with `scp`.

## Coolify backups and restore

People guides: [deploy/COOLIFY.md](../../../deploy/COOLIFY.md) section 10 and [coolify-restore-by-hand.md](../coolify-restore-by-hand.md). On Coolify `manage.sh backup` and `manage.sh restore` do not exist (no `deploy/.env`); Coolify makes the copies and sends them to S3. Its copies hold **no secrets**: those are in the recovery kit, which the human keeps off the server. The scheduled backups below were checked on a real Coolify 4; the S3 storage dialog and the restores were not.

### Coolify: S3 storage

Any S3-compatible provider. The guide's example is Backblaze B2: a **Private** bucket; its endpoint `s3.<region>.backblazeb2.com` (the region is the middle part, for example `eu-central-003`); Lifecycle Settings „Keep only the last version of the file” (otherwise deleted copies stay as hidden versions and are billed); an Application Key limited to that bucket, Read and Write (keyID = access key, applicationKey = secret key, shown once). In Coolify, S3 Storages, a new storage: endpoint with `https://`, bucket, region, access key, secret key; Coolify checks the connection when it is saved. The human types the keys; tell them to write the S3 details in the kit's last section („Date S3 (completați de mână)”).

### Coolify: scheduled backups

- **Database backup**: the resource's „Backups” page, „Add Backup”, „Database backup”, Database `postgres`, Frequency `daily`, „Add Schedule”. In the schedule window: „Enable S3” (the storage in „S3 storages”), Retention, „S3 backups”, „Backups to keep” (for example 14; `0` keeps all). „Back Up Now” once; „Executions” shows „Success” and the size. In the bucket the file lands under `…/databases/<team>/<resource>-postgres-<id>/pg-dump-church_db-<epoch>-<id>.dmp`: one folder per resource, so a bucket shared with other installs is safe.
- **Storage backup**: „Add Backup”, „Storage backup”, Backup target `Backend: uploads` (not `Backend: backups`), `daily`, „Create Schedule”; then „Enable S3” and „Back Up Now” the same way. Its „File-level consistency” warning: keep „Keep containers running”.
- The `backups` volume holds only the wizard's test copy (`chapp-backup-*`, with secrets); it is not part of Coolify's schedule and not needed for a restore.
- Later, „Back Up Now” is in the same window, opened by clicking the backup's row under „Schedules”.
- Before an update: „Back Up Now” on both ([update-rollback.md](update-rollback.md#coolify-update-and-rollback)).

### Coolify: restore on the same server

Data deleted or damaged, same server, same Coolify. Ask the human first: everything saved after the chosen copy is lost. The human restores the chosen database copy from the resource's Backups page, then the chosen copy of `Backend: uploads`, then presses Restart. Check: sign-in, a few records, a file. If this Coolify version offers no restore for one of them, use [putting a copy back by hand](#coolify-putting-a-copy-back-by-hand) with the file downloaded from the bucket.

### Coolify: restore on a new server

The old server is lost; the kit and the bucket remain.

1. The human gets the release archive and runs the bootstrap ([install.md](install.md#coolify-install)); the DNS records move to the new IPv4.
2. Paste the file, set both domains and „Keep prefixes”, Save. **Do not deploy yet.**
3. The human replaces, in Environment Variables, the values with the kit's. The kit itself writes `# În Coolify: <variable>` on the line above each of the five mapped secrets (from `COOLIFY_VARIABLES` in `backend/src/setup/recoveryKit.ts`, kept equal to `compose.coolify.yml` by its test); every other line keeps its own name:

   | Kit line | Coolify variable |
   | --- | --- |
   | `DB_PASSWORD` | `SERVICE_PASSWORD_64_DBPASSWORD` |
   | `JWT_SECRET` | `SERVICE_HEX_64_JWTSECRET` |
   | `JWT_REFRESH_SECRET` | `SERVICE_HEX_64_JWTREFRESH` |
   | `EMAIL_SETTINGS_ENCRYPTION_KEY` | `SERVICE_HEX_64_EMAILKEY` |
   | `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | `SERVICE_HEX_64_CERTSECRET` |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | the same names |
   | `APP_VERSION` | `APP_VERSION` (the version the copy was made with, or newer) |
   | `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY` | the same names, only when they differ from `15m` and `7d` |

   `DB_USER` is fixed in the file (`church_user`). `WEBAUTHN_RP_ID` is in the kit only when it was set (a migration), under the same name with „# În Coolify: WEBAUTHN_RP_ID” above it: then set it too. **Quotes:** a kit value with characters outside `A-Z a-z 0-9 _ @ % + = : , . / -` is written between single quotes, and a quote inside it as `\'`. The human pastes only what is between the outer quotes, with `\'` written as `'`. Values Coolify generated are plain letters, digits or hex and have no quotes.
4. Deploy. The database is empty and the log shows a setup code: the human does not open `/setup`.
5. Put the copies back by hand (next section), downloading them from the bucket.
6. Add the S3 storage and both schedules again (a new Coolify does not know the old ones); the human downloads a new kit.

### Coolify: putting a copy back by hand

Used for a restore on a new server and for a migration ([migrate-existing.md](migrate-existing.md)). Ask the human before step 3 (it stops the app) and before step 4 (it replaces the database). Container and volume names, as designed (to be confirmed on a real Coolify: `<service>-<resource id>` and `<resource id>_<volume>`):

```
sudo docker ps --format '{{.Names}}' | grep -E '^(postgres|backend|frontend)-'
sudo docker volume ls --format '{{.Name}}' | grep -E '_uploads$'
```

`PG`, `API`, `WEB` are the three containers with the same id, `VOLUME` the `<id>_uploads` volume. When more than one resource matches, ask the human which one is the new app.

1. **Download from the bucket** (skip for a migration: the copies are already in `/root/restore-download`). The keys go in a mode 600 env file the human fills and that is deleted right after, as in [Archive from S3](#archive-from-s3), with `RCLONE_CONFIG_S3_REGION=<region>` too (B2 needs it). List with `lsf -R --files-only s3:<bucket>`, then:

   ```
   sudo install -d -m 700 /root/restore-download
   sudo docker run --rm --env-file /root/rclone-s3.env -v /root/restore-download:/data rclone/rclone:1.68.2 copyto s3:<bucket>/<database-copy> /data/database.dump
   sudo docker run --rm --env-file /root/rclone-s3.env -v /root/restore-download:/data rclone/rclone:1.68.2 copyto s3:<bucket>/<files-copy> /data/uploads.tar.gz
   sudo rm -f /root/rclone-s3.env
   sudo ls -l /root/restore-download
   ```

   The human picks the newest database copy and the newest copy of `Backend: uploads` from the list (Coolify's own file names; not checked yet).
2. **Check the database copy**: `sudo docker exec -i PG pg_restore --list < /root/restore-download/database.dump > /dev/null && echo "copy ok"`. No `copy ok` (for example „input file appears to be a text format dump”): stop and ask; nothing was changed.
3. **Stop** the app, the database keeps running: `sudo docker stop WEB API`.
4. **Database**, rebuilt in one transaction (an error leaves the old data as it was):

   ```
   sudo docker exec -i -e PGOPTIONS="-c client_min_messages=warning" PG sh -c 'set -e
   sql="$({ printf "%s\n" "DROP SCHEMA IF EXISTS public CASCADE;" "CREATE SCHEMA public AUTHORIZATION pg_database_owner;" "GRANT USAGE ON SCHEMA public TO PUBLIC;"; pg_restore --clean --if-exists --no-owner -f -; })"
   printf "%s\n" "$sql" | psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1 --single-transaction > /dev/null' < /root/restore-download/database.dump
   ```

   Silent on success. Any output is an error: stop and ask.
5. **Files**: `sudo tar -tzf /root/restore-download/uploads.tar.gz | head -n 5` must show the app's folders (`branding/`, `certificates/`, …, possibly after `./`). When every name starts with one more folder, add `--strip-components=1` after `tar -xzf /from/uploads.tar.gz` below. The current files move to `.before-restore-<epoch>`; nothing is deleted:

   ```
   sudo docker run --rm -v VOLUME:/uploads -v /root/restore-download:/from:ro alpine:3.22 sh -c 'set -e; d=/uploads/.before-restore-$(date +%s); mkdir "$d"
   for e in /uploads/* /uploads/.[!.]*; do [ -e "$e" ] || continue; case "$e" in /uploads/.before-restore*) continue ;; esac; mv "$e" "$d"/; done
   tar -xzf /from/uploads.tar.gz -C /uploads'
   ```
6. **Start**: the human presses Restart in Coolify. The backend's start-up gives `/app/uploads` to the app user (uid 1001) and runs the migrations: the log shows „✅ Migrations completed successfully”, and no „Cod de configurare” line (an administrator exists). „❌ Migration failed”: the copy is newer than `APP_VERSION`; set the newer version and Redeploy.
7. **Check** with the human: sign-in with an existing account, records, a logo or a document, a test e-mail from Setări (the saved e-mail password decrypts only with the old `SERVICE_HEX_64_EMAILKEY`). Then, after the human's yes: `sudo rm -rf /root/restore-download` (it holds the church's data). The `.before-restore-*` folder is removed only on the human's decision.
