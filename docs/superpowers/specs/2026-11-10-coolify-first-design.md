# Coolify-first install — design

Date: 2026-11-10. Status: draft for the author's review.

## Intent

The product is sold to churches that run it on their own server. The author prefers Coolify over the bare
`install.sh` path because Coolify gives a panel: logs, terminal, restart and redeploy buttons, deploy history,
scheduled backups to S3, notifications. Today the Coolify path is the hard one: a Git application in a hidden
"Raw" mode, eleven required variables typed by hand (seven of them secrets), a script run from a laptop with a
Coolify API token, a setup code that disappears on the first redeploy, and backups that do not reach S3.

This work makes Coolify the main, low-friction path, and fixes the gaps found while testing it on real servers:
a lost setup code, no visible app version, secrets that are lost together with the server, and an image set that
does not run on the cheapest (Arm) servers.

A trial on a real Coolify (v4, 2026-11) proved the core of the new path: a pasted "Docker Compose" resource with
Coolify-generated secrets, HTTPS, `/api/v1` routed to the backend with "Keep prefixes", Postgres 17, and Coolify's
own database and volume backups offered for the compose services.

## Who it is for

Someone in a church with an empty server (Ubuntu or Debian, any provider, x86 or Arm, at least 4 GB RAM is
comfortable, 2 GB is the floor). They may not know SSH: most providers have a web console where a command can be
pasted. The minimum technical step we ask for is **one pasted command**; everything after it happens in web pages.

## Goals

1. A new church installs on Coolify with: one pasted command, then in Coolify paste the compose file, set the
   domain on two components, choose "Keep prefixes" on the backend, press Deploy. No variable typed by hand.
2. Day-to-day work happens in Coolify: logs, redeploy, update and rollback (change `APP_VERSION`, redeploy),
   backups of the database and the uploads to S3 scheduled in Coolify.
3. Nothing is lost when the server is lost: a recovery kit holds every secret the app needs, kept off the server.
4. The setup code is never lost: while there is no administrator, every start prints a new code.
5. The app shows its version to administrators.
6. Images run on amd64 and arm64.
7. An existing install of the previous code base (Git-built Coolify resources, Postgres 17) can move to the new
   images keeping its database, uploads and secrets; the move is rehearsed on made-up data by
   `deploy/tests/migrate-existing.sh` and described step by step in a guide.

## Non-goals

- No app-side scheduler that uploads backups to S3 on Coolify. Coolify already does it, with retention, alerts and
  a restore button; the app's own backup (`backup.sh`) stays for the `install.sh` path only.
- No automatic upgrade of the app. An unattended failed update at night is worse than two clicks. The app only
  shows its version.
- No control of Docker from inside the app (logs of other containers, restart buttons). That would need the Docker
  socket in the app, and a compromised app would own the server. Coolify is the panel.
- No more investment in the `install.sh` path beyond keeping it working (Postgres 17, version display).
- No Coolify API automation in the first version: creating the resource through the API would need an API token,
  which Coolify's installer cannot create.

## Anti-goals (a failure even if it works)

- Any secret typed by hand, printed in a log, or visible to the frontend container.
- A redeploy that changes a secret (sessions, encrypted e-mail passwords, certificate verification and push
  subscriptions would all break).
- A restore that needs something that existed only on the lost server.
- The church's domain, names or data in this repository.

## Decisions

### 1. The Coolify resource: a pasted "Docker Compose" service

`deploy/compose.coolify.yml` is rewritten for Coolify's "Docker Compose" (empty) service type, pasted into Coolify;
it is no longer a Git application in Raw mode. Churches have no access to the private repository, so the file must
not depend on it.

- **Secrets are Coolify magic variables**, generated on the first deploy and kept across redeploys, editable in
  Environment Variables (needed by a migration):
  `DB_PASSWORD: ${SERVICE_PASSWORD_64_DBPASSWORD}`, `JWT_SECRET: ${SERVICE_HEX_64_JWTSECRET}`,
  `JWT_REFRESH_SECRET: ${SERVICE_HEX_64_JWTREFRESH}`, `EMAIL_SETTINGS_ENCRYPTION_KEY: ${SERVICE_HEX_64_EMAILKEY}`,
  `PUBLIC_CERTIFICATE_VERIFICATION_SECRET: ${SERVICE_HEX_64_CERTSECRET}`. Postgres uses the same
  `SERVICE_PASSWORD_64_DBPASSWORD`. The identifiers have no underscores (Coolify's rule).
  The email key must be exactly 64 hex characters (`EmailSettingsService` rejects anything else, and only when
  e-mail is first used, so a wrong format would not show at deploy). The first step of the work is to confirm on a
  real Coolify how many characters `SERVICE_HEX_32` and `SERVICE_HEX_64` produce and to pick, per secret, the
  variable that gives 64 hex characters for the email key (expected: `SERVICE_HEX_32`) and at least that much for
  the others. The backend also checks the email key's format at start and refuses to start with a clear Romanian
  message, so a wrong value is seen at the first deploy, not weeks later. *(Builder's call.)*
- **Routing:** the frontend declares `SERVICE_URL_FRONTEND_3001`, the backend `SERVICE_URL_BACKEND_3000: /api/v1`.
  In Coolify the person sets the same host on both (backend with path `/api/v1`) and sets the backend's
  "Path prefixes" to **Keep prefixes** (the default strips `/api/v1` and every API call answers 404; seen in the
  trial). If the prefix arrives stripped anyway, the backend still answers: it treats a request path without
  `/api/v1` as if it had it, and logs one warning per start telling the person to set "Keep prefixes". A wrong
  setting then costs nothing to a non-technical user. *(Builder's call.)*
- **PUBLIC_URL** comes from `${SERVICE_URL_FRONTEND}`. The backend's existing check that refuses a port in the
  address on Coolify must accept what Coolify puts there (in the trial: `https://<host>` with no port).
- **Optional settings** (rate limits, `BACKUP_KEEP`, expiry times, `WEBAUTHN_RP_ID`, `VAPID_*` for a migration)
  keep `${NAME:-default}` so Coolify lists them but nobody has to fill them.
- **`APP_VERSION`** has a default equal to the release the file was published with, so a pasted file works as is.
- **Image addresses** are written into the file at release time from `deploy/release.env` (`REGISTRY`), like the
  other release files; the registry address is not a secret (access is controlled by the key).
- **The old Raw-mode Git application path is removed** from the file and the guide (there are no real installs on
  it). `deploy/tests/coolify.test.mjs` is rewritten for the new file.

### 2. The frontend never sees the secrets

In this Coolify mode every variable reaches every container (seen in the trial: the frontend had `DB_PASSWORD`,
`JWT_SECRET` and the rest). The frontend image therefore starts Next.js with an **allowlist** of variables
(`PATH`, `HOME`, `NODE_ENV`, `PORT`, `HOSTNAME`, `INTERNAL_API_URL`, the `NEXT_*` it needs, and whatever else
the build proves it reads) and drops everything else before `node` starts. Same treatment for any other container
whose image we own. Postgres is a stock image; it receives the variables but is not exposed.
A test runs the frontend image with a secret in its environment and asserts the Node process does not see it.

### 3. VAPID keys made by the backend

VAPID keys are a key pair, which Coolify cannot generate. When `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` are not set,
the backend generates a pair on its first start and stores it in the database (private key encrypted with the
existing settings encryption key). Environment values, when set, win (a migration keeps the old pair, so push
subscriptions keep working). The pair goes into backups with the database and into the recovery kit.

### 4. Postgres 17 everywhere

All compose files move to `postgres:17-alpine`, and the backend image ships `pg_dump`/`pg_restore` 17 (the
Dockerfile comment explains why the client must match the server's major version). There are no real installs on
15; the CHANGELOG says a test install on 15 is reinstalled or restored from a backup into a new install. The
existing restore-kit and backup tests run against 17.

### 5. Backups on Coolify

The guide shows the person how to: add their S3 storage in Coolify (any S3-compatible provider; the guide's
example is a cheap one), schedule a **Database backup** of `postgres` (daily) and a **Storage backup** of
`Backend: uploads` (daily or weekly), with retention, and how to restore each from Coolify. The app's own
`backup.sh` and its S3 upload stay for `install.sh` installs. Neither kind contains the secrets; see 6.

### 6. Recovery kit

A page in Settings, for administrators only, after re-entering the password: **Descarcă kitul de recuperare**.
It downloads a text file with every secret the app needs to read its own data on a new server (the five secrets
above, the VAPID pair, the app version, the date) and short Romanian instructions: keep it in a password manager
and a printed copy, never on the server; and a blank section where the person writes their S3 bucket details
(the app does not know Coolify's S3 credentials). The download is written to the audit log (without the values).
The list of secrets reuses the one the app's own backup already uses (`backend/src/setup/backupSecrets.ts`),
so the two never drift apart. The last step of the setup wizard offers the kit too (it can be skipped), and the
app shows administrators a reminder until a kit has been downloaded, and again after any of these secrets
changes. *(Offering it in the wizard is the builder's call.)* The restore guide starts from the kit: new server, the command, paste the compose file, put the kit's
values in Coolify's variables before the first deploy, restore the database and uploads from S3.

### 7. A new setup code on every start, while there is no administrator

`SetupService.ensureCode()` today prints a code only when none exists. It changes to: while setup is not complete
and no administrator exists, every start issues a new code (replacing the old hash) and prints it once on the
console. Once an administrator exists, nothing is printed (unchanged). The guide says: lost the code? press
Restart in Coolify and read the backend log.

### 8. Version display

- `/health` returns `version` (from `APP_VERSION`, set in every compose file).
- Settings shows "Versiunea X.Y.Z" to administrators.
- No "new version available" notice for now (author's decision, 2026-11-10): the repository and images are
  private, so a notice would need a public file the author does not want to set up yet. It can be added later.

### 9. The bootstrap command

`deploy/coolify-bootstrap.sh`, pasted as one command on an empty Ubuntu/Debian server, run as root:

1. checks the OS, memory, disk and architecture;
2. asks (silently) for the registry key and runs `docker login` for the private registry;
3. installs Coolify with Coolify's own installer, passing `ROOT_USERNAME`, `ROOT_USER_EMAIL`,
   `ROOT_USER_PASSWORD` asked from the person (silently), so the first Coolify account exists before Coolify is
   reachable on the internet;
4. opens only the ports Coolify needs and says which ones;
5. prints the compose file (with the image addresses and version already filled in), and a short command that
   prints it again later;
6. prints the next steps in Romanian: the DNS record to add **before** opening the address (a resolver that saw
   "no such name" remembers it for up to an hour), the Coolify address, and the clicks from Goal 1.

**How it reaches the server:** the same way as the `install.sh` path today. Each church receives a key from the
provider (it can read the release files and pull the images, and can be revoked per church). The person pastes the
existing download command (`curl` with the key, unpacking the release archive into `/opt/church-app`), then runs
`sudo bash /opt/church-app/deploy/coolify-bootstrap.sh`. The release archive carries the script and
`compose.coolify.yml`. The same key is used for `docker login`, so Coolify's later pulls (update, rollback) keep
working; the guide says what to do when the key is replaced (run `docker login` again).

Every message is Romanian; every value typed by the person is read with `read -s` and never echoed or logged.
Tests run the script against fakes, like the existing `deploy/tests`.

### 10. arm64 images

Author's decision (2026-11-10): the existing release workflow keeps publishing the Intel/AMD (amd64) images and is
renamed so that is clear ("Release (Intel/AMD amd64)"). A second, similar workflow, "Release (ARM arm64)", run after
it with the same version, builds and scans the arm64 images from the same tag and joins them with the amd64 ones
under the same version tag, so one image address works on both kinds of server. Scans, OCI labels and retention
stay as they are. The CHANGELOG line saying images are amd64 only goes away.

### 11. Guides

`deploy/COOLIFY.md` is replaced by a step-by-step guide for the flow above, verified on a real Coolify, written for
a non-technical reader (big steps, plain words), plus its `docs/guide/ai/` counterpart. It covers: the bootstrap
command, DNS first, pasting the file, the two domains and Keep prefixes, Deploy, the setup code (and Restart if
lost), S3 backups, the recovery kit, update and rollback, and migrating an existing install. Nothing in it names a
real church, domain or person.

## Migrating an existing install (generic part, in the repository)

The move is Postgres 17 to Postgres 17 (the previous layout already runs 17); a different major version is out
of scope and the guide says so. The guide describes the move from the previous code base's Coolify layout (separate Git-built backend and frontend
applications, a Coolify-managed Postgres, uploads in a host directory, an API on its own subdomain):

1. note every secret from the old backend's variables into a recovery kit first; where a name appears twice,
   find which value the running app uses before anything else;
2. check `WEBAUTHN_RP_ID`: passkeys are bound to it; if it is not the new address's host, set it explicitly;
3. stop the old applications (the database stays), take a fresh `pg_dump` and copy the uploads directory;
4. create the new resource with the old secrets entered in its variables before the first deploy;
5. restore the dump and the uploads into the new volumes, deploy, check;
6. keep the old resources stopped, not deleted, for some weeks; optionally keep the old API subdomain pointing at
   the new backend for one or two weeks for phones that still run the old cached app.

`deploy/tests/migrate-existing.sh` is updated to rehearse exactly this (Postgres 17, the new compose file).
The plan for the author's own install is kept outside this repository.

## Constraints

- Code, comments, commits, docs: English. Only end-user UI and script messages: Romanian.
- No church domain, real names or member data in the repository; `node scripts/release/scan-terms.mjs .` reports 0
  before every commit.
- Files stay under about 400 lines; split when they grow.
- Feature branches into `dev` (squash), `dev` into `main` (merge commit). Nothing is pushed without the author's
  consent.

## Left to the builder

- The exact allowlist of frontend variables and where it lives (entrypoint script or Node wrapper).
- How the backend detects a stripped `/api/v1` prefix and what it logs.
- The recovery kit's file format and name, and the reminder's wording (Romanian, plain).
- The order of the work in the plan, as long as each part ships with its tests.

## Decided by the builder (author may object)

- Which cheap provider the guide uses as its example. *(Builder's call unless the author objects: Backblaze B2,
  which the author already uses.)*
