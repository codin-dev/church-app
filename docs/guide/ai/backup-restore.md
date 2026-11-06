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
