# Migrating an existing install to the Coolify resource

Part of the [operator reference](OPERATOR.md). Read its safety rules first. People guide: [migrate-existing.md](../migrate-existing.md).

The source is the previous code base's Coolify layout: a Backend and a Frontend application built by Coolify from Git, a Coolify-managed PostgreSQL (a separate resource), uploads in a host directory bind-mounted at `/app/uploads`, and often the API on its own subdomain (for example `api.app.exemplu.ro`). The target is one „Docker Compose” resource made from `deploy/compose.coolify.yml` ([install.md](install.md#coolify-install)), on the same Coolify. The old database and folder are only read, so going back stays possible until the old resources are deleted.

The rehearsal `deploy/tests/migrate-existing.sh` replays these steps on made-up data (old code with its seed, then the new instance from the output of `deploy/coolify-compose.sh`, Postgres 17, the old secrets in the magic variables, the copy commands of step 3 and the by-hand restore commands of [backup-restore.md](backup-restore.md#coolify-putting-a-copy-back-by-hand)). Coolify's screens and the container and volume names are as designed, not checked on a real Coolify yet.

## Scope

- **PostgreSQL 17 to 17 only.** Another major version on the old side: stop and tell the human; it is out of scope (`pg_restore` of another major and the backend's `pg_dump` 17 are not covered).
- One old install, one new resource, the same domain for the people (the Frontend's domain stays the address they use).
- Downtime: from stopping the old applications to the check, usually under an hour. Get the human's yes for the window.

## Preconditions

```
sudo docker ps --format '{{.Names}}  {{.Image}}  {{.Status}}' | grep -i postgres
sudo docker exec OLD_PG postgres --version
df -h /root /var/lib/docker
```

`OLD_PG` is the old database's container (the human confirms which line it is). The version must be `17.x`. Free space on `/root` for the dump and the uploads archive, plus as much again in Docker's directory. Before step 1, on the same server: the release archive ([install.md](install.md#coolify-preconditions)), then the human runs `sudo bash /opt/church-app/deploy/coolify-bootstrap.sh`. With Coolify running it says „Coolify este deja instalat pe acest server; nu îl instalez din nou și nu creez alt cont.”, checks the account, asks only the key, runs `docker login` (the old Git-built applications never needed it), opens the `ufw` ports when `ufw` is active, and prints the compose file. It changes nothing of the old resources.

## Steps

### 1. The old secrets, into a hand-made kit (human)

The human copies from the old Backend's Environment Variables into their password manager: `DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `EMAIL_SETTINGS_ENCRYPTION_KEY`, `PUBLIC_CERTIFICATE_VERIFICATION_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `WEBAUTHN_RP_ID`, `FRONTEND_URL` when present. You never see the values.

**A name listed twice** (an application variable and a shared one, or a build and a runtime entry): only one reaches the running process. While the old Backend still runs, the human opens its Terminal in Coolify and runs `printenv <NAME>` for that name, and keeps the value it prints. This is the one exception to the rule against `printenv` in a backend container: the human runs it, reads it, and nothing of it reaches you or the chat.

`EMAIL_SETTINGS_ENCRYPTION_KEY` must be exactly 64 hex characters; the new backend refuses to start otherwise („EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.”). The human counts it; a different value means the old app could not have used e-mail either: stop and ask.

### 2. The passkey name

Passkeys are bound to the RP ID. Old RP ID: `WEBAUTHN_RP_ID`, or else the host of `FRONTEND_URL`. New RP ID: `WEBAUTHN_RP_ID` of the resource, or else the host of `SERVICE_URL_FRONTEND` (the Frontend's domain).

- Equal: leave `WEBAUTHN_RP_ID` empty.
- The new host is the old RP ID or ends with `.<old RP ID>`: set `WEBAUTHN_RP_ID=<old RP ID>` in step 5.
- Otherwise the passkeys cannot move: tell the human; people sign in with their password and register new passkeys.

### 3. Stop the old applications, take the copies

After the human's yes, the human presses Stop on the old Frontend and the old Backend in Coolify (the database keeps running). Then:

```
sudo install -d -m 700 /root/restore-download
sudo docker exec OLD_PG sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' | sudo tee /root/restore-download/database.dump > /dev/null
sudo tar -czf /root/restore-download/uploads.tar.gz -C <old-uploads-folder> .
sudo ls -l /root/restore-download
sudo docker exec -i OLD_PG pg_restore --list < /root/restore-download/database.dump > /dev/null && echo "copy ok"
```

`<old-uploads-folder>` is the host path of the old Backend's `/app/uploads` (its Persistent Storage in Coolify). Expected: both files with a size above 0, and `copy ok`. A 0-byte dump: wrong container name or `pg_dump` failed; repeat. The copies hold the church's data: they stay in the mode 700 folder and are deleted after the check.

### 4. The new resource, not deployed

The human pastes the compose file (New Resource, „Docker Compose”), replaces the pre-filled `sslip.io` domains as in [install.md](install.md#coolify-in-the-panel): Frontend `https://<domain>` (the address people already use), Backend the same domain with Path `/api/v1` and „Keep prefixes”, and saves. If Coolify warns that the domain belongs to the old Frontend, the human removes it from the stopped old Frontend first and notes that (to put it back when going back).

### 5. Old secrets into the new variables, before the first deploy

The human edits Environment Variables of the new resource:

| Old variable | New variable |
| --- | --- |
| `DB_PASSWORD` | `SERVICE_PASSWORD_64_DBPASSWORD` |
| `JWT_SECRET` | `SERVICE_HEX_64_JWTSECRET` |
| `JWT_REFRESH_SECRET` | `SERVICE_HEX_64_JWTREFRESH` |
| `EMAIL_SETTINGS_ENCRYPTION_KEY` | `SERVICE_HEX_64_EMAILKEY` |
| `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | `SERVICE_HEX_64_CERTSECRET` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | the same names (both, or push subscriptions are lost) |
| `WEBAUTHN_RP_ID` (step 2) | `WEBAUTHN_RP_ID` |

Exactly as copied, no surrounding quotes or spaces. Why before the first deploy: Postgres creates its volume with the first `SERVICE_PASSWORD_64_DBPASSWORD` and never changes it afterwards; the session keys sign the tokens of people already signed in; the e-mail key decrypts the saved e-mail password; the certificate secret verifies documents already issued. The old `DB_PASSWORD` is not strictly needed (a dump carries no role passwords), but keeping it keeps the hand-made kit and Coolify in agreement. Variables of the old layout that do not exist in the new file (`APP_DOMAIN`, `FRONTEND_URL`, `WEBAUTHN_ORIGIN`, `DB_HOST`, `REGISTRY`, …) are **not** added.

### 6. Deploy, then restore into the new volumes

1. Deploy. The new database is empty: the backend runs all migrations and prints a setup code; the human does **not** open `/setup` (whoever finishes the wizard owns the install). Expected log: „Web push keys ready (source: env)” (the old pair).
2. [Putting a copy back by hand](backup-restore.md#coolify-putting-a-copy-back-by-hand), steps 2 to 7, with the files already in `/root/restore-download` (its step 1, the download, is skipped). The restart runs the new migrations over the old history and gives the copied files (root-owned after `tar`) to the app user.

### 7. Check (human, with you)

- `curl -s https://<domain>/api/v1/setup/status`: `"required":false` and `"adminExists":true`.
- Sign-in with an existing account and its old password; a session from before the move may survive (same JWT secrets).
- A passkey sign-in on a phone, when people used passkeys.
- A logo or a document opens (uploads).
- Setări, Email, a test message: the saved e-mail password decrypts with the old key.
- Setări shows „Versiunea X.Y.Z”. The human downloads the recovery kit from the new app and replaces the hand-made one. When `WEBAUTHN_RP_ID` was set, the human first checks that the new kit has the `WEBAUTHN_RP_ID=` line with the same value.
- Coolify backups set up ([backup-restore.md](backup-restore.md#coolify-scheduled-backups)).

After the human's yes: `sudo rm -rf /root/restore-download`.

### 8. Afterwards

- The old Backend, Frontend, database and uploads folder stay **stopped, not deleted**, for some weeks. Deleting them is the human's decision.
- Optional, for one or two weeks: the old API subdomain on the new Backend, so phones still running the old cached app keep working. Backend „Domains”: `https://<domain>/api/v1,https://api.<domain>/api/v1`, „Keep prefixes”, Redeploy. Its DNS already points at this server. Remove it afterwards and Redeploy.

## Going back

Until the old resources are deleted: the human stops the new resource, puts the domain back on the old Frontend if it was moved, and starts the old Backend and Frontend. The old database was only read by `pg_dump`. Everything written in the new app since the move is lost: say so first.

## Failure signs

| Sign | Cause and next step |
| --- | --- |
| `pg_restore --list` fails on the dump | The dump is incomplete; repeat step 3 before anything else |
| Restore prints errors (step 4 of the by-hand restore) | Nothing was changed (one transaction). Collect the first lines and stop: usually an old database of another major version |
| „❌ Migration failed” after the restart | An old history the new migrations do not expect: stop, go back, give the log to the vendor |
| The wizard shows after the restart | The restore did not reach this resource's `postgres` (wrong `PG`): stop the new app, check the names, repeat |
| Sign-in works, sessions from before the move do not | `SERVICE_HEX_64_JWTSECRET`/`JWTREFRESH` differ from the old values; harmless (people sign in again), or the human corrects them and restarts |
| E-mail test fails with a decryption error | `SERVICE_HEX_64_EMAILKEY` is not the old key: the human corrects it (step 1) and restarts |
| Passkeys refused | `WEBAUTHN_RP_ID` (step 2) |
| Backend cannot reach the database after a change of `SERVICE_PASSWORD_64_DBPASSWORD` | It was changed after the first deploy: put the first value back |
