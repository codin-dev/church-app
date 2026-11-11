# Update and rollback

Part of the [operator reference](OPERATOR.md). Read its safety rules first. People guide: [update-rollback.md](../update-rollback.md).

## Update

`manage.sh update [version] [--allow-downgrade]` moves the install to a new version, with a data copy before and an automatic rollback when the new version does not become healthy. The app is stopped (maintenance, Caddy answers 503 „Aplicația se actualizează. Reveniți în câteva minute.”) from the copy until the end. Ask the human before you run it.

### Preconditions

```
cd /opt/church-app/deploy
sudo grep -E '^(STATE|FROM|TO|BACKUP)=' .update-state 2>/dev/null || echo "no .update-state"
sudo grep -E '^(APP_VERSION|REGISTRY|COMPOSE_FILE)=' .env
git -C /opt/church-app describe --tags
grep -E '^(REGISTRY|APP_VERSION)=' release.env
sudo docker compose -p church-app ps
df -h
```

- No `STATE=running` (else update refuses; see [Rollback](#rollback)), and no operation running (the `pgrep` line of the [status check](OPERATOR.md#status-check-before-every-operation)).
- **The new release archive is downloaded first, then `update`.** The Compose files (`compose.yml`, `.env.example`, `Caddyfile`) come from this folder, not from the target images. With a `release.env` in the folder, an explicit version that differs from it prints the warning below; without one, new images with old files show up only when the new version fails to start (exit 2).
- Registry install: without an argument the target is `APP_VERSION` of `release.env`; `REGISTRY=` in `.env` wins over `release.env`. An explicit version must match the downloaded release. When `APP_VERSION` of `release.env` differs from it, `update` only warns and goes on: „Atenție: release.env din … este al versiunii …, nu al versiunii cerute …: fișierele Compose din acest folder nu sunt ale versiunii ….” then „Pentru o actualizare sigură descărcați întâi eticheta versiunii … (release tag) de la furnizor în …, apoi rulați: manage.sh update” (the folder named is the checkout, `/opt/church-app`), then „Dacă această actualizare se termină cu ieșire 0, după ce descărcați eticheta nu mai rulați manage.sh update (versiunea este deja instalată), ci aplicați fișierele Compose noi cu: docker compose -p church-app up -d (în …)”. Seeing it means the new release was not downloaded first: tell the human; do not interrupt the running update (an interruption leaves `STATE=running`). When it ends, by its exit code:
  - Exit 2 (rolled back): download the release (below), then, after the human's yes, `sudo ./manage.sh update` without a version.
  - Exit 0 (the new version runs on the old Compose files): repeating `update` does nothing („Versiunea … este deja instalată. Nu e nimic de făcut.”, exit 0, no `compose up`), so never report that as the fix. Download the release (below); then, after the [start check](OPERATOR.md#status-check-before-every-operation) (`.update-state` says `STATE=done`) and the human's yes, `sudo docker compose -p church-app up -d` in `/opt/church-app/deploy`. That is the command the scripts print themselves: Compose reads `compose.yml` and `.env` of that folder (`APP_VERSION` is already the new one) and recreates only the services whose configuration changed. A new required variable missing from `.env` makes Compose refuse before it changes anything; then stop and ask. After: `sudo docker compose -p church-app ps` (all healthy).
  - Other codes: their row in [Exit codes](#exit-codes-of-managesh-update).
- No `release.env`, or the placeholder one of a source checkout, gives no warning. Source install (`COMPOSE_FILE` names `compose.source.yml`): the target is `source-<short hash>` of the checkout, and tracked files must be unmodified.
- The PostgreSQL major of the data folder (`PG_VERSION`) must be the one of the `postgres:` image in the new `compose.yml`. When it differs, `update` refuses before it stops anything (exit 1, nothing changed): „Versiunea nouă folosește PostgreSQL …, iar baza de date de acum a fost făcută cu PostgreSQL …. …”. Never run `docker compose up -d` with the new files then; tell the human the way is a backup, a new install and a restore ([Restore on a new server](backup-restore.md#restore-on-a-new-server)).
- At least 3 GB free where Docker keeps its data (`UPDATE_MIN_DISK_KB`, default 3145728). Old images are the usual cause of a full disk ([Old images](#old-images)).
- Registry login: Docker reuses the login made at install. If `REGISTRY_KEY` is in the environment (or `.env`), update logs in with it; the human gives it, never you.
- A large database: migrations may need more than 180 s; the human may set `UPDATE_HEALTH_SECONDS` (`sudo UPDATE_HEALTH_SECONDS=600 ./manage.sh update`; after `sudo`, so it reaches the script).

Downloading the release (registry install from a release archive, `/opt/church-app` has no `.git`): the human gives the new archive's address and types the key:

```
read -rsp 'Access key: ' KEY && echo
sudo mkdir -p /opt/church-app
curl -fL -H "Authorization: Bearer $KEY" -H "Accept: application/octet-stream" <archive-address> | sudo tar -xz -C /opt/church-app
unset KEY
```

Unpacking over the folder replaces only the tracked files of `deploy/`. `deploy/.env`, `deploy/.update-state*`, `deploy/.setup-code-shown` and `deploy/.env.before-restore` are not in the archive and stay as they are. Then check `release.env` as above and run `update`.

**Registry install from a git checkout** (older installs; `/opt/church-app/.git` exists): fetch the tag instead, `cd /opt/church-app && sudo git fetch --depth 1 origin tag <release-tag> && sudo git checkout <release-tag>`. Source installs (`--from-source`) always fetch the tag this way. A source install (`--from-source`) always needs the git checkout: `update` refuses without one („Folderul … nu este un depozit git; nu pot actualiza din cod sursă.”).

### Command

```
cd /opt/church-app/deploy
sudo ./manage.sh update
sudo ./manage.sh update 0.0.3
sudo ./manage.sh update 0.0.1 --allow-downgrade
```

`--allow-downgrade` is the human's decision only; going back after a good update is `rollback`, not this. Long operation: see the detach advice in [OPERATOR.md](OPERATOR.md#scope-and-safety-rules).

What it does: lock; reads `.env`; refuses on `STATE=running`; the target; same version: „Versiunea … este deja instalată. Nu e nimic de făcut.” (exit 0); older target without `--allow-downgrade`: refused; disk check; pulls or builds the images (the app still runs); writes `STATE=running` (the earlier `done` record is kept in `.update-state.prev`); stops `frontend` and `backend`; starts `postgres`; makes `chapp-preupdate-*`; writes its name in `BACKUP=`; checks there is room for a rollback (about three times the archive in the backups volume and in the install folder's disk); writes the new `APP_VERSION` in `.env`; recreates `backend` and `frontend` and waits for both to be healthy. Success: `STATE=done`, the older `chapp-preupdate-*` archives are removed (this one stays). Failure after the copy: automatic rollback to `FROM` with the copy.

### Expected output

„Descarc imaginile versiunii …...” (or „Construiesc imaginile versiunii … din cod (durează câteva minute)...”), „Încep actualizarea de la … la …. Aplicația este oprită cât timp durează.”, „Datele de acum au fost salvate în copia chapp-preupdate-… (rămâne pe server).”, „Actualizarea la versiunea … s-a terminat. Aplicația rulează.”, „Dacă ceva nu merge, reveniți cu: manage.sh rollback (datele de după actualizare se pierd). Versiunea anterioară: ….”, and after a second update „Revenirea la versiunea de dinaintea actualizării precedente (…) nu mai este posibilă.”

After: `sudo docker compose -p church-app ps` (all healthy), `sudo grep -E '^(STATE|FROM|TO)=' .update-state` (`STATE=done`), and the human checks the app.

### Exit codes of manage.sh update

| Code | Meaning | Next step |
| --- | --- | --- |
| 0 | Done (or the version was already installed: „Nu e nimic de făcut.”). The app runs the new version | Check the app |
| 1 | Failed and nothing changed: a check, the build or the pull failed before maintenance („… Aplicația rulează mai departe pe versiunea …; nu am schimbat nimic.”, „Nu este destul spațiu pe disc pentru actualizare …”, „Versiunea … este mai veche decât cea instalată …”, „Nu știu la ce versiune să actualizez. …”, „Codul sursă are modificări nesalvate …”), or maintenance stopped before the data were touched and the old version runs again („Aplicația rulează din nou pe versiunea …. Nu s-a schimbat nimic.”). Usage errors also exit 1 | Fix the cause in the message, then repeat |
| 2 | Failed and rolled back automatically: „Versiunea … nu a pornit corect. Revin la … cu datele din copie.” then „Am revenit la versiunea …; datele sunt cele de dinainte de actualizare. Copia … rămâne pe server.” The old version runs with the data from before. `.update-state` is back to the earlier record (maybe an older `done`, maybe absent) | Do **not** run `rollback`. Read `sudo docker compose -p church-app logs backend --tail 100` (failed migration, old Compose files, too short a wait) and tell the human |
| 3 | Failed and the rollback failed too: the message starts with „REVENIREA A EȘUAT. Aplicația poate fi oprită sau într-o stare mixtă.” `STATE=running` stays; the `chapp-preupdate-*` copy is kept | Stop and ask. Fix the cause (usually disk: `df -h`), then, after the human's yes, `sudo ./manage.sh rollback --yes` |
| 3 | Failed and nothing changed, but the old version would not start again: „Aplicația nu a putut fi pornită din nou pe versiunea … sau nu a ajuns în stare bună. Datele și versiunea nu au fost schimbate.” `STATE=unchanged`, or no file when even that could not be written (a full disk) | Nothing to undo; never `rollback` (it refuses). Fix the cause (usually the pre-update copy failed for lack of space), then after the [start check](OPERATOR.md#status-check-before-every-operation), `sudo docker compose -p church-app up -d`, or `sudo ./manage.sh update` again |
| 130 | Interrupted: „Actualizarea a fost întreruptă. Versiunea și datele pot să nu se potrivească.” `STATE=running` stays | Ask, then `sudo ./manage.sh rollback --yes` |

Telling the two code-3 cases apart: the first prints „REVENIREA A EȘUAT” and leaves `STATE=running`; the second prints „Datele și versiunea nu au fost schimbate” and leaves `STATE=unchanged` or no file. Check with `sudo grep '^STATE=' .update-state` (no output, or a missing file, is the second case too).

Other refusals (exit 1): „O actualizare anterioară (de la … la …) a fost întreruptă sau nu s-a încheiat. Rulați mai întâi: manage.sh rollback” (see the `running` row in [State files](OPERATOR.md#state-files); not after a restore); „Lipsește APP_VERSION din .env.”; „Lipsește adresa registry-ului …”; „Versiune nepermisă: …”; „Autentificarea la … a eșuat. …”; „Nu pot scrie …/.update-state. Nu am schimbat nimic. …”. Warnings after success: „Atenție: nu am putut scrie …; comanda manage.sh rollback nu va ști la ce să revină.” and „Atenție: copiile mai vechi de dinaintea actualizărilor nu au putut fi șterse.”

## Rollback

`manage.sh rollback [--yes]` goes back to `FROM` of `.update-state`, with the data of the `BACKUP` copy. **Everything saved after that update is lost.** It also finishes an interrupted update or a failed automatic rollback (`STATE=running`).

When it is right:

- `STATE=running`, and no `restore` ran since: yes, after asking. This is the only case you propose it.
- `STATE=done`: only when the human decides to undo the last successful update and accepts losing everything saved since. Never as a fix for an ordinary failure.
- `STATE=unchanged`, no file, after an update exit 2, or after a `restore`: never.

### Preconditions

```
cd /opt/church-app/deploy
sudo grep -E '^(STATE|FROM|TO|BACKUP)=' .update-state
sudo ./manage.sh backup list
df -h
```

The `BACKUP` archive must appear in the list (an empty `BACKUP=` means the update stopped before its copy; then only the version goes back, the data stay). Tell the human the version it goes back to (`FROM`), the copy it uses, and that data saved since are lost.

### Command

```
sudo ./manage.sh rollback --yes
```

Without `--yes` it prints „Revenirea la versiunea … ÎNLOCUIEȘTE datele de acum cu cele din copia …. Tot ce s-a salvat după actualizare se pierde.” and „Scrieți REVENIRE pentru a continua:”. Then: `STATE=running`; `APP_VERSION=FROM` in `.env`; the copy's database and uploads restored (stops `backend` and `frontend`; the copy's secrets are not applied); `backend` and `frontend` recreated and waited for. Success: „Am revenit la versiunea …. Aplicația rulează.” and „Copia … rămâne pe server.”; `.update-state` and `.update-state.prev` are removed. Only one step back is possible.

### Exit codes of manage.sh rollback

- `0`: back on `FROM`, app running.
- `1`: refused, nothing changed: „Nu există nicio actualizare de anulat.”; „Ultima actualizare (de la … la …) s-a oprit înainte să fi schimbat ceva: … nu este nimic de anulat. Nu am schimbat nimic. …” (`STATE=unchanged`); „Copia … făcută înainte de actualizare nu mai există pe server (sau nu pot verifica). …” (stop and ask: the way out is `APP_VERSION=<FROM>` in `.env` first, then a `restore` of an archive made on `FROM` or older, both the human's decision; see [No pre-update copy](#no-pre-update-copy)); „Fișierul … nu este valid. Contactați furnizorul.” (stop and ask); „Revenirea a fost anulată. Nu am schimbat nimic.”; „Nu pot scrie ….”; usage („Folosire: manage.sh rollback [--yes]”).
- `3`: the rollback failed: „REVENIREA A EȘUAT. …”, `STATE=running` stays. Maybe also „Baza de date este deja cea din copie, dar fișierele încărcate nu: cele de dinainte sunt în folderul .restore-old din volumul uploads. Nu porniți aplicația înainte de a repeta revenirea.” Stop and ask; fix the cause, then `rollback --yes` again. Do not start the app by hand.
- `130`: interrupted; `STATE=running` stays; it can be run again.

### No pre-update copy

When `rollback` says the copy is gone, the order is fixed, and it matters:

1. The human sets `APP_VERSION=<FROM>` in `.env` (`sudo nano /opt/church-app/deploy/.env`; `FROM` is in the message and in `.update-state`). Nothing is restarted yet: the running containers keep `TO` until the restore recreates them.
2. Then, after the human's yes, `sudo ./manage.sh restore <archive>` with an archive made on `FROM` or older (a newer one is refused: „Copia a fost făcută cu versiunea …”). `restore` reads `.env`, recreates `backend` and `frontend` on `FROM`, and `FROM`'s migrations run on the restored data. No extra restart.

The reverse order is harmful: `restore` first recreates the app on `TO`, whose migrations bring the restored data to `TO`'s schema; `FROM` started afterwards runs old code on a newer schema. If the restore is cancelled or stops before it changes the data, the data are still `TO`'s: `APP_VERSION=<TO>` goes back into `.env` before anything starts, then (start check, human's yes) `sudo docker compose -p church-app up -d`. Watch for „Datele de acum nu au fost schimbate și aplicația a fost pornită din nou. .env nu a fost schimbat.”: the stopped restore has then already started `FROM` on `TO`'s data, so put `TO` back and run that `up -d` at once. Not proven yet on a real server.

## Old images

`update` never removes images; each version adds a backend and a frontend image. Keep the installed version (`APP_VERSION`) and the one `rollback` goes to (`FROM`). Only on a server with one install, and only after the human agrees. First the list:

```
cd /opt/church-app/deploy
NOW="$(sudo sed -n 's/^APP_VERSION=//p' .env | head -n 1)"
PREV="$(sudo sed -n 's/^FROM=//p' .update-state 2>/dev/null | head -n 1)"
[ -n "$NOW" ] || echo "APP_VERSION not read: stop, the list would include the installed image"
echo "Kept: ${NOW} ${PREV}"
sudo docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '/church-app-(backend|frontend):' | grep -v -e ":${NOW}\$" -e ":${PREV:-nothing-to-keep}\$"
```

If `APP_VERSION not read` appears, stop: with an empty `NOW` the list includes the image that runs now. Otherwise show the list to the human. With their yes, the same pipeline ends in `| xargs -r sudo docker image rm`. If `PREV` is empty, remove only images the human recognises. `docker image rm` refuses an image a container uses. Never `docker system prune` or `docker volume prune`. Not proven yet on a server with many versions.

## Coolify update and rollback

People guide: [deploy/COOLIFY.md](../../../deploy/COOLIFY.md) section 11. On Coolify `manage.sh update` and `manage.sh rollback` do not exist; there is no automatic rollback and no `.update-state`. Coolify's screens below were checked on Coolify v4.7.5.

### Coolify: update

1. The human opens „Backups”, clicks the `postgres` row under „Schedules” (window „Edit backup schedule”), presses „Back Up Now” and waits for „Success” under „Executions”; the same for `Backend: uploads` ([backup-restore.md](backup-restore.md#coolify-scheduled-backups)) and notes the version shown in Setări, card „Despre aplicație” („Versiunea instalată: X.Y.Z”).
2. In the resource's Environment Variables: search `APP_VERSION`, click the row, „Value” = the new version (`X.Y.Z`, as the vendor gives it), „Update Variable”. The page then shows „You have changes that haven't been saved yet”; never press „Reset” there.
3. The menu next to „Restart”: „Pull latest and restart” (not „Restart current version”, which keeps the downloaded images). Both images change tag; the backend runs the migrations at start („✅ Migrations completed successfully” in its log).
4. Check: Setări shows the new version; sign-in works.

Never update by pasting a newer printed file: Coolify keeps the `APP_VERSION` default it stored on the first paste, so only the variable changes the version. When a release note says the compose file itself changed, follow that note.

Failure signs: the deploy cannot pull (`manifest unknown`: the version does not exist, or has no image for this processor, for example arm64 before the ARM release ran; `unauthorized`/`denied`: the key, see below); „❌ Migration failed” in the backend log (roll back, then ask the vendor).

### Coolify: rollback

1. After the human's yes: `APP_VERSION` back to the old version, „Pull latest and restart”.
2. When the old version does not start or misbehaves, the new version's migrations already changed the database: restore the database copy from step 1 of the update ([backup-restore.md](backup-restore.md#coolify-restore-on-the-same-server)). Everything saved since that copy is lost; say so and get a yes first.

### Coolify: key replaced

Coolify pulls with the server's own `docker login` (made by the bootstrap). When the vendor replaces the key, pulls fail with `unauthorized` until the human logs in again on the server. The human runs, in their own console (the key is typed at the hidden prompt, never by you):

```
grep '^REGISTRY=' /opt/church-app/deploy/release.env
read -rsp 'Cheia nouă: ' KEY && echo
printf '%s' "$KEY" | sudo docker login <registry-host> -u church-client --password-stdin
unset KEY
```

`<registry-host>` is the part of `REGISTRY` before the first `/`. Expected: `Login Succeeded`. Running `sudo bash /opt/church-app/deploy/coolify-bootstrap.sh` again does the same (Coolify already running: it asks only the key, then logs in and prints the file and the next steps; nothing is reinstalled).
