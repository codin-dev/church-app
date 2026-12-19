# Coolify and environment variables

Part of the [operator reference](OPERATOR.md). Read its safety rules first.

## Coolify

An install from Coolify uses `deploy/compose.coolify.yml`, pasted as a „Docker Compose” resource („Docker Compose Empty” in older Coolify versions) (people guide [deploy/COOLIFY.md](../../../deploy/COOLIFY.md); steps in [install.md](install.md#coolify-install)). **None of `install.sh`, `manage.sh`, `update.sh`, `restore.sh` is used there**: they start their own Caddy and work on `deploy/.env`, which does not exist on Coolify. On such a server `manage.sh domain show` answers „Acest server nu folosește serverul web inclus (Caddy), deci domeniul se gestionează în Coolify (sau în proxy-ul pe care îl folosiți), nu cu această comandă.”

The file is not copied from the repository: `bash deploy/coolify-compose.sh` (or `coolify-bootstrap.sh --print-compose`) prints it with the registry and the release version from `release.env` filled in. Every variable of the resource reaches every container; the frontend image keeps only what it needs before Next.js starts, so it never sees the secrets. Postgres is `postgres:17-alpine`, with user `church_user` and database `church_db` fixed in the file.

### Coolify variables

Coolify's magic variables are generated on the first deploy, kept across redeploys and shown (and editable) in the resource's Environment Variables. The human reads and edits them there; you never ask for their values.

| In Coolify | Reaches the backend as | Change after the first deploy |
| --- | --- | --- |
| `SERVICE_PASSWORD_64_DBPASSWORD` (64 letters and digits) | `DB_PASSWORD`, and Postgres's `POSTGRES_PASSWORD` | Never: the database volume was created with it and would not open |
| `SERVICE_HEX_64_JWTSECRET`, `SERVICE_HEX_64_JWTREFRESH` | `JWT_SECRET`, `JWT_REFRESH_SECRET` | Signs everyone out. Ask |
| `SERVICE_HEX_64_EMAILKEY` (exactly 64 hex characters) | `EMAIL_SETTINGS_ENCRYPTION_KEY` | Never: saved e-mail passwords and the stored push key pair become unreadable. A value that is not 64 hex characters stops the backend at start („EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.”) |
| `SERVICE_HEX_64_CERTSECRET` | `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | Never: issued documents stop verifying |
| `SERVICE_URL_FRONTEND` (from the Frontend's domain) | `PUBLIC_URL` | Through the Frontend's domain only. On Coolify (`DEPLOY_PLATFORM: coolify`, set in the file; never add or remove it) a missing domain, a port or a path stops the backend with „Coolify nu a dat adresa site-ului: …”, „Adresa site-ului primită de la Coolify are port: …” or „Adresa site-ului primită de la Coolify nu este validă: …”, each followed by „În Coolify, la serviciul Frontend, scrieți domeniul ca https://<domeniu>, fără port și fără cale (de exemplu https://biserica.exemplu.ro), iar la serviciul Backend https://<domeniu>/api/v1. Apoi apăsați Redeploy.” |
| `SERVICE_URL_BACKEND_3000`, `SERVICE_URL_FRONTEND_3001` | routing only (`/api/v1` to port 3000, the rest to 3001) | Do not edit; the domains are set in each service's „Domains” |
| `APP_VERSION` (default: the release the file was printed for) | `APP_VERSION`, and the image tag of both services | Yes: this is the update and the rollback ([update-rollback.md](update-rollback.md#coolify-update-and-rollback)) |
| `WEBAUTHN_RP_ID` (default empty: the host of the address) | `WEBAUTHN_RP_ID` | Only for a migration, before the first deploy ([migrate-existing.md](migrate-existing.md)); otherwise passkeys stop matching |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (default empty) | the same | Empty: the backend makes a pair on its first start and keeps it in the database, encrypted with the e-mail key. Both set: they win (a migration or a restore keeps the old pair). Only one set: both are ignored with a warning |
| `UPDATE_FEED_URL` (not in the file) | none: the Coolify file does not pass it, so the address baked into the image is used | No. The backend fetches that public file every 12 hours to tell administrators and secretaries about new versions; it needs outbound HTTPS to `gist.githubusercontent.com`. An unreachable address only hides the notice |
| `BACKUP_KEEP`, `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`, `PUBLIC_CERTIFICATE_OTP_RATE_LIMIT_PER_HOUR`, `NOTIFICATION_PROVIDER` | the same | Yes (defaults `7`, `15m`, `7d`, `900000`, `1000`, `200`, `console`), then Redeploy |

| `GEOCODING_PROVIDER_ORDER`, `GEOAPIFY_GEOCODING_KEY`, `TOMTOM_GEOCODING_KEY`, `TOMTOM_GEOCODING_STORAGE_APPROVED`, `TOMTOM_GEOCODING_COMPARISON_APPROVED` | the same | Optional. Enter keys through the resource's environment settings and redeploy. See [hybrid geocoding](../hybrid-geocoding.md) before enabling a provider |

The songs hub needs no variable: an administrator connects it in Setări → "Bibliotecă de cântări", and the "Cântări" menu item then opens the hub. The reverse proxy must overwrite `X-Forwarded-Host` (Coolify's does).

Fixed in the file (do not add them as variables): `NODE_ENV`, `DEPLOY_PLATFORM`, `PORT`, `API_PREFIX`, `DB_HOST` (`postgres`, the service on the resource's own network), `DB_PORT`, `DB_USER`, `DB_NAME`, `BACKUP_DIR`, `INTERNAL_API_URL` (frontend). There is no `APP_DOMAIN`, `REGISTRY` or `CADDY_ADMIN_URL` on Coolify.

The recovery kit uses the backend's names (`DB_PASSWORD`, `JWT_SECRET`, …); [backup-restore.md](backup-restore.md#coolify-restore-on-a-new-server) maps them to the names above.

## Environment variables

`deploy/.env` is created by `install.sh` from `deploy/.env.example`, mode 600. Compose reads it for the stack and passes it whole to `backend` (`env_file`); the frontend gets none of it. After editing it (the human, with `sudo`), the containers keep the old values until `sudo docker compose -p church-app up -d` (after the [start check](OPERATOR.md#status-check-before-every-operation)); `docker compose restart` does not reread `.env`. Archives carry the secrets from the backend container's environment, not from the file: after an edit of a secret, recreate the container before relying on a new backup. „Change after install” says whether a change is safe.

### In .env.example

| Variable | Role | Default | Change after install |
| --- | --- | --- | --- |
| `REGISTRY` | Registry of the images | from `release.env` at install; `local` for `--from-source` | A new release tag does not change it: `.env` wins over `release.env`. The human edits it only when the vendor moves the registry |
| `APP_VERSION` | Image tag that runs | from `release.env`, or `source-<hash>` | Never by hand; `update` and `rollback` write it (except the documented restore fallback) |
| `DB_HOST` | Database host | `postgres` | No; `compose.yml` forces `postgres` |
| `DB_PORT` | Database port | `5432` | No |
| `DB_USER` | Database role | `church_user` | No; the migrations refer to it |
| `DB_NAME` | Database name | `church_db` | No |
| `DB_PASSWORD` | Database password | generated (`openssl rand -hex 24`) | No: the database volume was created with it. Losing it means the database does not open |
| `NODE_ENV` | Mode | `production` | No; `compose.yml` forces `production` |
| `PORT` | Backend port inside the container | `3000` | No (health checks and Caddy use 3000) |
| `API_PREFIX` | API path | `/api/v1` | No (Caddy routes `/api/v1/*`) |
| `PUBLIC_URL` | First address, `http://<ip>` (with `:<HTTP_PORT>` when not 80) | set by install | Not for a domain (that is saved in the database by the wizard or `domain set` and wins). Only when the server's IP changes, together with `SERVER_PUBLIC_IP`; ask the human. The backend refuses to start in production without `PUBLIC_URL` or `FRONTEND_URL` |
| `SERVER_PUBLIC_IP` | Public IPv4; the domain's DNS must point at it | `--ip` or the lookup | Only when the IP really changes |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Sign sessions | generated (`openssl rand -hex 32`) | Changing signs everyone out. Ask |
| `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY` | Session lifetimes | `15m`, `7d` | Yes, then `sudo docker compose -p church-app up -d` |
| `EMAIL_SETTINGS_ENCRYPTION_KEY` | Encrypts saved passwords (email) | generated | No: saved passwords become unreadable |
| `PUBLIC_CERTIFICATE_VERIFICATION_SECRET` | Public verification of certificates | generated | No: issued documents stop verifying |
| `PUBLIC_CERTIFICATE_OTP_RATE_LIMIT_PER_HOUR` | Verification SMS limit per hour | `200` | Yes (a positive whole number), then `sudo docker compose -p church-app up -d` |
| `GEOCODING_PROVIDER_ORDER` | Comma-separated order of optional geocoders | empty | Yes, after reviewing [provider requirements](../hybrid-geocoding.md). Recreate the backend after changes |
| `GEOAPIFY_GEOCODING_KEY`, `TOMTOM_GEOCODING_KEY` | Backend credentials for external geocoding | empty | The human enters credentials in the backend environment. Keep them separately when moving the installation |
| `TOMTOM_GEOCODING_STORAGE_APPROVED`, `TOMTOM_GEOCODING_COMPARISON_APPROVED` | Enable licensed TomTom result storage and cross-provider comparison | `false` | Yes, only with the applicable approval |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web push key pair | generated once with the backend image | No: every device must subscribe again. Install replaces both together when one is missing |
| `CADDY_ADMIN_URL` | Caddy admin API seen from the backend | `http://caddy-admin:2019` | No; `compose.yml` forces it. Empty (Coolify) means no bundled proxy |
| `BACKUP_DIR` | Archive folder in the container | `/app/backups/install` | No; `compose.yml` forces it |
| `BACKUP_KEEP` | Archives kept on the server and in the bucket | `7` | Only with the human's yes (lowering it makes the next backup delete every archive beyond it). Local retention runs in the backend container and uses its value from the last `sudo docker compose -p church-app up -d`; the S3 pruning uses the value each `manage.sh backup` run reads |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY` | S3 copy outside the server; all four or none | empty | Yes; the human types the keys |
| `BACKUP_S3_REGION` | Optional S3 region (for example `eu-central-1`) | empty | Yes |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS` | API rate limit | `900000`, `1000` | Yes, then `sudo docker compose -p church-app up -d` |
| `NOTIFICATION_PROVIDER` | Notification channel (`console`, `twilio`, `email`, `whatsapp`) | `console` | Yes, with its credentials |

### Added by install.sh (only when not the default)

| Variable | Role | Change after install |
| --- | --- | --- |
| `COMPOSE_FILE` | `compose.yml:compose.source.yml` for a `--from-source` install; `update` reads it to build instead of pull | No |
| `HTTP_PORT`, `HTTPS_PORT` | Published ports, for test machines only; a real server keeps 80 and 443 | No |

### Read from the environment of a script call

Given after `sudo`, for example `sudo UPDATE_HEALTH_SECONDS=600 ./manage.sh update`. Most are read when the script starts, before it loads `.env`, so the same name in `.env` has no effect on them. The exceptions: `update` reads `REGISTRY_KEY` and `REGISTRY_USER` after loading `.env`, and `install.sh` reads `INSTALL_HEALTH_SECONDS` after loading it, so a value in `.env` wins there.

| Variable | Used by | Default | Role |
| --- | --- | --- | --- |
| `REGISTRY_KEY` | `install.sh`, `update` | asked at the terminal (install) or none (update) | Registry key. The human types it; never in a command line you write or in a file |
| `REGISTRY_USER` | `install.sh`, `update` | `church-client` | Registry user |
| `CHURCH_PROJECT` | every script | `church-app` | Compose project name. Read only from the environment, not from `.env`; `backup schedule` writes it into the cron line and names the cron file after it. One install per server: leave it unset |
| `UPDATE_HEALTH_SECONDS` | `update`, `rollback` | `180` | Seconds to wait for each service to be healthy |
| `UPDATE_MIN_DISK_KB` | `update` | `3145728` | Free space required; never lower it |
| `DOMAIN_HEALTH_WAIT` | `domain` | `120` | Seconds to wait after the backend restart |
| `RCLONE_IMAGE` | `backup` | `rclone/rclone:1.68.2` | rclone image for S3 |
| `BACKUP_CRON_DIR`, `BACKUP_LOG_FILE` | `backup schedule` | `/etc/cron.d`, `/var/log/church-app-backup.log` | Folder of the schedule file (`church-app-backup`, or `church-app-backup-<p>` for another project) and log path (`church-app-backup-<p>.log` for another project) |
| `INSTALL_HEALTH_SECONDS` | `install.sh` | `180` | Wait for health at install |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | `create-admin.js` | none | Recovery account ([install.md](install.md#setup-wizard)) |

Test hooks, never on a real server: `INSTALL_SKIP_CHECKS`, `INSTALL_OS_RELEASE`, `INSTALL_MEM_KB`, `INSTALL_DISK_KB`, `INSTALL_UID`, `INSTALL_IP_LOOKUP_URL`, `INSTALL_TTY`, `WAIT_STEP_SECONDS`, `UPDATE_DISK_KB`, `UPDATE_WORK_DISK_KB`, `RESTORE_DISK_KB`.

### Optional backend settings (not in .env.example)

| Variable | Role |
| --- | --- |
| `FRONTEND_URL` | Overrides the address used in links. Not needed on a new install. When it differs from the saved domain, also set `WEBAUTHN_RP_ID` (host name, no `https://`) and `WEBAUTHN_ORIGIN` (full address with `https://`) to the same address, or passkeys stop matching the links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | Mail server, when not set in the app's settings; `SMTP_USER` and `SMTP_PASSWORD` go into archives and come back on restore |
| `UPDATE_FEED_URL` | Address of the public update feed, baked into the backend image; the backend reads it every 12 hours to tell administrators and secretaries about new versions. Set it to an empty value (`UPDATE_FEED_URL=` in `.env`) to turn the check off. Needs outbound HTTPS to `gist.githubusercontent.com` |
| `SMSO_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `REDIS_URL` | SMS and cache credentials; also carried by archives |

`DB_*` are written into archives but never put back by a restore.
