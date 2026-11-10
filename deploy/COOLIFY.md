# The app on Coolify

For anyone who already has a server with [Coolify](https://coolify.io). Coolify handles HTTPS and routing; the app comes as a single Compose file, `deploy/compose.coolify.yml`. **Do not use** `install.sh`, `manage.sh`, `update.sh` or `restore.sh` on Coolify: they start their own proxy (Caddy) and work with a folder on the server.

How to read this text: what it says about the Compose file and the app was tried with a local copy of the Traefik proxy (see "What has been verified"). What it says about Coolify's behavior (Raw mode, labels, `env_file`) was read in the Coolify v4 source code (`ApplicationDeploymentJob.php`, `parsers.php`). What it says about Coolify's screens and options is marked **[unverified]**: a real Coolify was not running when it was written, so the option names may change in your version.

**Required: Raw mode** (the "deploy file as-is" option of a Docker Compose application, see step 1) **[unverified: the option name]**. In the usual mode Coolify rewrites the file: it doubles the `$` sign in labels (no rule matches, the site gives 404) and adds an `env_file` with all the variables to all the services (the frontend would receive the secret keys). In Raw mode it does neither, and Compose fills in `${...}` from the variables you set. The Coolify proxy must be Traefik (not Caddy).

The published images run on amd64 (Intel/AMD) and, for versions where the ARM release was run, arm64 (Arm servers). Publishing a version: run the Intel/AMD release workflow, then the ARM one with the same version (see `docs/RELEASING.md`).

## 1. The resource

1. In Coolify: a new project, a new resource of type **Application from a Git repository**, with the "build pack" **Docker Compose** and the Compose file location `deploy/compose.coolify.yml` **[unverified: the names on the screens]**. Then turn on the Raw option ("deploy file as-is" in the "Compose deployment" screen) **[unverified]**. Do not paste the file into a Coolify "Service": it has no Raw mode, adds its own `env_file` and may double `$` in labels, so the frontend would receive the secret keys and the routes would not match. Raw mode needs a Git repository that Coolify can access (the copy of the repository containing `deploy/compose.coolify.yml`).
2. The images are `${REGISTRY}/church-app-backend:${APP_VERSION}` and `${REGISTRY}/church-app-frontend:${APP_VERSION}`. `REGISTRY` and `APP_VERSION` are given to you by whoever delivered the app (the same `release.env` as for `install.sh`). To build from source, replace each `image:` with a `build:` pointing to the `backend/` and `frontend/` folders.
3. **Leave the "Domains" field of the services empty** **[unverified]**. Routing is done by the Traefik labels in the file; a domain also set in Coolify would create a second set of rules.
   The file connects `backend` and `frontend` to the external network `coolify` (where the proxy sees the containers; `traefik.docker.network=coolify`) and to a private network `app`; the database is only on `app`. The services find each other by names that exist only on the private network (`<ROUTER_NAME>-api`, `<ROUTER_NAME>-db`), so they are not confused with those of other resources on the shared network.
4. Add in DNS an A record from the chosen address to the Coolify server, before the first start (the certificate is requested on first access).

## 2. Variables

In Raw mode Coolify does not discover the variables by itself: **add them yourself, all of them, to the resource's environment variables** **[unverified]**. Those written `${NAME:?}` in the file are required: without them startup is refused, naming what is missing. The list to add: `REGISTRY`, `APP_VERSION`, `APP_DOMAIN`, `DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `EMAIL_SETTINGS_ENCRYPTION_KEY`, `PUBLIC_CERTIFICATE_VERIFICATION_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, plus `ROUTER_NAME` if you want a value other than `church`.

| Variable | What it is |
| --- | --- |
| `REGISTRY`, `APP_VERSION` | where the images come from and which version |
| `APP_DOMAIN` | the address without `https://` and without a port, for example `biserica.exemplu.ro`. The proxy rules and `PUBLIC_URL` are made from it |
| `DB_PASSWORD` | the database password |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | the login session keys |
| `EMAIL_SETTINGS_ENCRYPTION_KEY` | the key with which email passwords are stored encrypted |
| `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | the key for the public verification of certificates |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | the phone notification keys (the pair is made once and never changed: otherwise phones must subscribe again) |

Optional, with a default value: `ROUTER_NAME` (default `church`; change it if you have a second installation on the same Coolify, the name must be unique and without dots), `DB_USER`, `DB_NAME`, `DB_HOST` (default `<ROUTER_NAME>-db`, the database in the same file), `BACKUP_KEEP` (how many copies are kept, default 7), `NOTIFICATION_PROVIDER` and the request limits.

**Generating the secrets.** Each key (apart from VAPID) is a random text of 64 characters. Use your password manager's generator, or on your computer `openssl rand -hex 32` (once for each key; `openssl rand -hex 24` for the database password). Copy the value directly into the field in Coolify; do not write it in a command, a message or a file in the repository. The VAPID pair is made with the app's image (it shows you the two keys on screen, once):

```
docker run --rm --entrypoint node REGISTRY/church-app-backend:VERSION -e "const k=require('web-push').generateVAPIDKeys();console.log(k.publicKey);console.log(k.privateKey)"
```

Keep all these values in a safe place (the password manager). Without `EMAIL_SETTINGS_ENCRYPTION_KEY` a restore cannot read the saved email passwords.

## 3. How the address is routed

A single address: `/api/v1/...` and `/health` go to the `backend` service, everything else to `frontend`. The labels in the file do this with **explicit rules, without stripping the prefix**: the app requires the path to stay `/api/v1/...`. The "domain with a path on the backend service" variant in Coolify may strip the prefix (the prefix-stripping option, **[unverified]** whether it is on by default); with stripping, the backend receives `/setup/status` instead of `/api/v1/setup/status` and answers 404. That is why the labels variant was chosen.

The names `http`, `https` and `letsencrypt` (the entry points and the certificate resolver of the Coolify proxy) and the fact that the proxy has `exposedbydefault=false` are taken from the Coolify source code (`proxy.php`), not yet run on a real Coolify. On `http` the file puts a redirect to `https`. If you use a Coolify "destination" whose network is not named `coolify`, change the external network's name in the file (`networks:` and the label `traefik.docker.network`).

## 4. First start

1. Start the resource. The backend runs the database migrations by itself at startup.
2. In the `backend` service's log the line "Cod de configurare (valabil până la următoarea pornire)" ("Setup code (valid until the next start)") appears. Every start (a Redeploy or Restart too) prints a new code and the old one stops working, until the administrator exists; if you lost the code, restart the backend and read the new one. Open `https://<address>/setup` and **type the code into the page**; do not open addresses of the form `...?code=...`: Traefik's access log (if it is on) keeps the whole address, code included.
3. The wizard has no "Adresa" (Address) step: the address is `APP_DOMAIN` (through `PUBLIC_URL`). Without its own proxy, the app saves no domain from the wizard and ignores one saved earlier: the address stays the one in `APP_DOMAIN`. `APP_DOMAIN` is just the host name, without `https://`, without a path and without a port, with a dot (for example `biserica.exemplu.ro`); a value with a path or a scheme stops the backend from starting, with a message. The same for a value with a port (for example `biserica.exemplu.ro:8443`), because Traefik's `Host()` rule does not match a port: the backend stops with "APP_DOMAIN must be a bare host name, without a port" and with the explanation in Romanian. This check is turned on by `DEPLOY_PLATFORM: coolify`, already written in `compose.coolify.yml`; do not add or remove it. The remaining steps are as in any installation. The "Copii de siguranță" (Backups) step makes a trial copy.

## 5. Backups

The copy is made in the app, with a command that does not need a terminal:

```
su-exec appuser node dist/scripts/backup-run.js
```

It runs in the `backend` container, from the `/app` folder. It writes the archive name on the last line, and the full location (`/app/backups/install/chapp-backup-....tar.gz`) in the status messages. Two runs at once do not overlap (a lock in the database), and after each copy the oldest ones beyond `BACKUP_KEEP` are deleted.

- **Scheduled copy**: in Coolify, the resource's "Scheduled Tasks", the command above, for example once a night, with the **full** name of the backend container, as `docker ps` shows it (probably of the form `<uuid>-backend-1`, deduced from the Compose rules, **not verified on a real Coolify**) **[unverified]**.
- **Where it ends up**: in the resource's `backups` volume, so on the same server. Sending to an S3 space from `backup.sh` is made for the server installed with `install.sh` and **is not available here**. Move the archives off the server with whatever you already use for Docker volumes (for example copy from `/var/lib/docker/volumes/<resource>_backups/_data/install`), or with Coolify's backup and S3 features **[unverified: I did not check whether they cover a Postgres defined in a Compose file]**. The archive contains passwords and keys: keep it in a safe place.
- **Before an update**: `su-exec appuser node dist/scripts/backup-run.js --pre-update` makes a copy with its own name (`chapp-preupdate-...`) which the automatic cleanup never deletes. After a successful update you can delete it manually from the volume.

## 6. Updating

1. Make the pre-update copy (above) and note its name and the current version.
2. Change `APP_VERSION` in the resource's variables and press "Redeploy" **[unverified]**. The migrations run when the backend starts. Check `https://<address>/health` and log in.

## 7. Going back to the old version

1. Put the old `APP_VERSION` back and redeploy. If the new version did not get to change the database, that is all there is to do.
2. If the new version's migrations ran (new tables or columns appeared), the old version may not understand them: also restore the data from the `chapp-preupdate-...` copy (next section). Data written after the update is lost.

## 8. Restoring the data (manual)

The steps are done on the Docker server (SSH), with the container names from `docker ps` (in Coolify they have a suffix with the resource identifier). They were run as written, on a local copy of the resource. `PG` is the `postgres` container, `API` the `backend` container, `WEB` the `frontend` container, `VOLUME` the `uploads` volume (see `docker volume ls`), `FILE` the archive name.

```
docker stop WEB API
mkdir -p restore && cd restore
docker cp API:/app/backups/install/FILE .        # or put the archive here by any other path
tar -xzf FILE                                    # database.dump, manifest.json, secrets.env, uploads/
docker exec -i PG pg_restore --list < database.dump > /dev/null   # must not give an error; otherwise stop

# the database: the schema is rebuilt in a single transaction; on an error the old data stays
docker exec -i -e PGOPTIONS="-c client_min_messages=warning" PG sh -c 'set -e
sql="$({ printf "%s\n" "DROP SCHEMA IF EXISTS public CASCADE;" "CREATE SCHEMA public AUTHORIZATION pg_database_owner;" "GRANT USAGE ON SCHEMA public TO PUBLIC;"; pg_restore --clean --if-exists --no-owner -f -; })"
printf "%s\n" "$sql" | psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -q -v ON_ERROR_STOP=1 --single-transaction > /dev/null' < database.dump

# the uploaded files: the current ones are moved into a .before-restore-<number> folder (nothing is deleted; a second restore makes a new one), then the ones from the copy are put in
docker run --rm -v VOLUME:/uploads -v "$PWD/uploads":/from:ro alpine sh -c 'set -e; d=/uploads/.before-restore-$(date +%s); mkdir "$d"
for e in /uploads/* /uploads/.[!.]*; do [ -e "$e" ] || continue; case "$e" in /uploads/.before-restore*) continue ;; esac; mv "$e" "$d"/; done
cp -a /from/. /uploads/; chown -R 1001:1001 /uploads'

docker start API WEB
```

If you restore onto a new resource, before starting put in the Coolify variables the same values as in `secrets.env` from the archive (`EMAIL_SETTINGS_ENCRYPTION_KEY`, `PUBLIC_CERTIFICATE_VERIFICATION_SECRET`, `JWT_*`, `VAPID_*`; `DB_PASSWORD` stays the new one); otherwise the saved email passwords can no longer be read and existing sessions are closed. Copy the values directly from the file into the Coolify fields. If the archive is from a newer version than the app, put the newer version first. After starting, check `https://<address>/health` and logging in. The domain is not part of the copy: it is `APP_DOMAIN` (a domain saved in the database by a Caddy installation is ignored here).

## What has been verified

On a computer, without Coolify: the Compose file with `docker compose config` (missing variables, no ports, the external network `coolify` plus a private one, the database only on the private one); then the app started with this file, a Traefik v3 with the Docker provider (with the same labels, on the `coolify` network), the real backend, a real PostgreSQL database and a frontend replaced by a small relay to the interface's development server. What was seen: `/api/v1/...` and `/health` reach the backend with the path intact, the rest the interface, `http` redirects to `https`, the frontend does not receive the secrets, uploading a file through the proxy, the scheduled copy, the pre-update copy and the restore from section 8 (twice in a row). Coolify's Raw mode behavior was verified only by reading its source code. Not verified: anything in the Coolify interface, real certificates (Let's Encrypt), fully built images, updating by changing the version.
