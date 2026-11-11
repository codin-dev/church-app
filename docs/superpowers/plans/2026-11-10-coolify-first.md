# Coolify-first install Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make a pasted Coolify "Docker Compose" service the main install path, with generated secrets, a setup code
that is never lost, a visible version, a recovery kit, arm64 images and guides, and Postgres 17 everywhere.

**Architecture:** The release archive gains `deploy/compose.coolify.yml` (Service mode, Coolify magic variables,
placeholders filled from `release.env` by `deploy/coolify-compose.sh`) and `deploy/coolify-bootstrap.sh`. The backend
gains small, separate units: version, prefix fallback, start-up key checks, stored VAPID keys, recovery kit. The
frontend image starts Next.js through an entrypoint that keeps only allowlisted variables.

**Tech Stack:** Bash, Docker/buildx, Express + TypeScript (vitest), Next.js App Router + Tailwind, PostgreSQL 17,
node:test for `deploy/tests` and `scripts/release`.

**Spec:** `docs/superpowers/specs/2026-11-10-coolify-first-design.md`

## Global Constraints

- Code, comments, commits, docs, test titles: English. Only end-user UI and script messages: Romanian.
- No church domain, real names or member data in the repository; `node scripts/release/scan-terms.mjs .` reports
  0 matches before every commit. Examples use `example.test` / `203.0.113.x`.
- Files stay under about 400 lines; split when they grow.
- Work on `feat/coolify-first` cut from `dev`; squash into `dev`. Nothing is pushed without the author's consent.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No secret is printed in a log, echoed by a script, or visible to the frontend process.
- Magic variable identifiers have no underscores after the type prefix: `DBPASSWORD`, `JWTSECRET`, `JWTREFRESH`,
  `EMAILKEY`, `CERTSECRET`. They never change once released (a rename makes Coolify generate new secrets).
- Postgres image: `postgres:17-alpine` everywhere.
- Backend tests: `cd backend && npx vitest run <path>`. Deploy tests: `node --test deploy/tests/<file>`.

## Review Focus

1. A Coolify redeploy or an edited compose file must keep every secret: the compose test pins the exact
   magic-variable names per service (Task 8).
2. A variable whose name merely resembles an allowed one (`NEXT_SECRET`, `PORTAL_TOKEN`, `HOSTNAME_X`) must not
   reach the frontend process (Task 6 test).
3. With "Keep prefixes" forgotten, `/health` still answers health, `/auth/login` reaches the auth route, and a
   correctly prefixed `/api/v1/auth/login` is untouched (no `/api/v1/api/v1`) (Task 4 test).
4. Only one of `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` set, or two backend starts at once on an empty table: the
   app ends with exactly one valid pair and says which source it used (Task 5 tests).
5. A wrong password on the recovery kit returns 401 with no file and no audit row; a secret containing quotes,
   `$` or spaces survives a round trip through the kit format (Task 7 tests).

---

### Task 0: Branch

- [x] **Step 1:** worktree `../church-app-coolify` on `feat/coolify-first` from `origin/dev`
  and carry over the untracked spec and this plan. Commit both: `docs: coolify-first design and plan`.

### Task 1: Postgres 17 everywhere

**Files:**
- Modify: `backend/Dockerfile:33-37` (stage `FROM postgres:17-alpine AS pgtools`; comment names 17),
  `docker-compose.yml`, `docker-compose.prod.yml`, `deploy/compose.yml` (image `postgres:17-alpine`),
  `docs/guide/ai/OPERATOR.md` (version mentions), `deploy/tests/migrate-existing.sh` (any `15`), `CHANGELOG.md`
  (Unreleased: "Postgres 17. A test install on 15 is reinstalled or restored from a backup into a new install.")
- Test: `deploy/tests/compose.test.mjs`

- [ ] **Step 1: Failing test** in `compose.test.mjs`: `test('every compose file uses postgres:17-alpine')` reads
  `deploy/compose.yml`, `deploy/compose.coolify.yml`, `docker-compose.yml`, `docker-compose.prod.yml`, and asserts
  each contains `postgres:17-alpine` and none contains `postgres:15`. Also assert `backend/Dockerfile` contains
  `FROM postgres:17-alpine AS pgtools`.
- [ ] **Step 2:** `node --test deploy/tests/compose.test.mjs` → FAIL.
- [ ] **Step 3:** Change the files listed. (`compose.coolify.yml` is rewritten in Task 8; change its image line now.)
- [ ] **Step 4:** Test passes; `grep -rn "postgres:15\|postgresql15" --exclude-dir=node_modules --exclude-dir=.git .`
  prints nothing except CHANGELOG history. Through the docker-ops agent: build the backend image and run
  `LD_LIBRARY_PATH=/opt/pgtools/lib /opt/pgtools/bin/pg_dump --version` → `pg_dump (PostgreSQL) 17.x`.
  Run the existing `node --test deploy/tests/restore.test.mjs deploy/tests/backup.test.mjs` → PASS.
- [ ] **Step 5:** Commit `chore: postgres 17 everywhere`.

### Task 2: App version

**Files:**
- Create: `backend/src/config/version.ts`, `backend/src/routes/system.routes.ts`,
  `frontend/src/components/settings/VersionInfo.tsx`
- Modify: `backend/Dockerfile` and `frontend/Dockerfile` (`ARG APP_VERSION=dev` + `ENV APP_VERSION=$APP_VERSION` in
  the final stage), `scripts/release/release.sh:109-110` (`--build-arg APP_VERSION="$version"`),
  `backend/src/routes/health.routes.ts` (adds `version`), `backend/src/index.ts` (mount
  `${apiPrefix}/system`), `frontend/src/app/dashboard/settings/page.tsx` (render `VersionInfo` for admins),
  `frontend/src/lib/api/system.ts` (new client)
- Test: `backend/src/config/__tests__/version.test.ts`, `backend/src/routes/__tests__/system.test.ts`,
  `scripts/release/release.test.mjs`

**Interfaces:**
- Produces: `appVersion(env?: NodeJS.ProcessEnv): string` — `env.APP_VERSION` trimmed, or `'dev'` when empty.
  `GET /api/v1/system/version` (authenticate + requireAdmin) → `{ success: true, data: { version: string } }`.
  `getVersion(): Promise<string>` in `frontend/src/lib/api/system.ts`.

- [ ] **Step 1: Failing tests:** `appVersion({ APP_VERSION: ' 1.4.2 ' }) === '1.4.2'`, `appVersion({}) === 'dev'`;
  `/health` body has `version: '1.4.2'` when `APP_VERSION=1.4.2`; `/api/v1/system/version` is 401 without a token,
  403 for a non-admin, 200 `{ version }` for an admin; `release.test.mjs` asserts the fake docker received
  `--build-arg APP_VERSION=<version>` for both images.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `VersionInfo` shows `Versiunea {version}` in small muted text at the bottom of the
  settings page; hidden when the request fails.
- [ ] **Step 4:** Tests pass; `cd frontend && npx tsc --noEmit` clean; in the local dev stack (docker-ops agent),
  open Settings as admin and see `Versiunea dev`.
- [ ] **Step 5:** Commit `feat: show the app version`.

### Task 3: A new setup code on every start while there is no administrator

**Files:**
- Modify: `backend/src/setup/SetupService.ts:94-101`, `backend/src/index.ts:195-196` (message unchanged except
  "o singură afișare" → "valabil până la următoarea pornire"), `backend/src/setup/__tests__/setupState.test.ts:80-90`

**Interfaces:**
- Produces: `ensureCode(): Promise<string | null>` — returns a new code (replacing the stored hash) when setup is not
  complete and no admin exists; `null` when setup is complete or an admin exists.

- [ ] **Step 1: Failing tests:** change `'the code is stored only as a hash'`: a second `ensureCode()` returns a
  different code and the stored hash equals the second one's. New: `'no code once an admin exists'` (create admin,
  `ensureCode()` → null, stored hash unchanged); `'no code once setup is complete'`.
- [ ] **Step 2:** Run `npx vitest run src/setup/__tests__/setupState.test.ts` → FAIL.
- [ ] **Step 3:** Implement with `replaceCodeHash` (already used by `issueCode`); delete `setCodeHashIfMissing`
  if nothing else uses it.
- [ ] **Step 4:** Tests pass, plus `setupClaim.test.ts` and `setupSteps.test.ts`.
- [ ] **Step 5:** Commit `feat(setup): a new setup code on every start until the admin exists`.

### Task 4: Start-up key check and stripped-prefix fallback

**Files:**
- Create: `backend/src/config/startupChecks.ts`, `backend/src/middleware/restorePrefix.ts`
- Modify: `backend/src/index.ts` (run checks before `listen`; mount `restorePrefix` right after `healthRoutes`),
  `backend/src/services/EmailSettingsService.ts` (export the regex `EMAIL_KEY_FORMAT`)
- Test: `backend/src/config/__tests__/startupChecks.test.ts`, `backend/src/middleware/__tests__/restorePrefix.test.ts`

**Interfaces:**
- Produces: `checkStartupKeys(env: NodeJS.ProcessEnv): string[]` — Romanian problems, empty when fine; in
  production `index.ts` logs each and exits 1. Rule: `EMAIL_SETTINGS_ENCRYPTION_KEY` must match `EMAIL_KEY_FORMAT`
  (message: `EMAIL_SETTINGS_ENCRYPTION_KEY trebuie să aibă exact 64 de caractere hexazecimale.`).
- Produces: `restorePrefix(prefix: string, logger?: Pick<Logger, 'warn'>): RequestHandler` — when `req.url` does
  not start with `prefix` and is not `/health` or `/health/...`, rewrites `req.url = prefix + req.url` and warns once
  per process: `Coolify a tăiat prefixul ${prefix}. În Coolify, la Backend, alegeți „Path prefixes: Keep prefixes”.`

- [ ] **Step 1: Failing tests:** 63- and 128-character keys produce one problem; 64 hex → `[]`. With supertest on a
  tiny app (`restorePrefix('/api/v1')` + a route at `/api/v1/auth/login` + `/health`): `GET /auth/login` → route
  hit; `GET /api/v1/auth/login` → hit, url not doubled; `GET /health` → health; two stripped requests → one warning.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests pass; full `npx vitest run` green.
- [ ] **Step 5:** Commit `feat: refuse a malformed email key and survive a stripped api prefix`.

### Task 5: VAPID keys generated and stored by the backend

**Files:**
- Create: `backend/migrations/084_app_keys.sql` (table `app_keys(name text primary key, value text not null,
  created_at timestamptz default now())`), `backend/src/repositories/AppKeysRepository.ts`,
  `backend/src/services/vapidKeys.ts`
- Modify: `backend/src/services/PushService.ts` (read keys from `vapidKeys`), `backend/src/config/env.ts:71-72`
  (keep env values as overrides), `backend/src/index.ts` (call `loadVapidKeys()` before `listen`),
  `backend/seeds` (register `app_keys` as INTENTIONALLY_EMPTY with reason "generated at start")
- Test: `backend/src/services/__tests__/vapidKeys.test.ts`

**Interfaces:**
- Produces: `loadVapidKeys(env?: NodeJS.ProcessEnv): Promise<{ publicKey: string; privateKey: string; source: 'env' | 'database' }>`
  and `currentVapidKeys(): { publicKey: string; privateKey: string } | null` (cached after load).
  Rules: both env keys set → `env`; exactly one set → warning, ignore env; otherwise read `vapid_public`/
  `vapid_private` rows; none → `webpush.generateVAPIDKeys()`, insert both with `ON CONFLICT DO NOTHING` in one
  transaction, then re-read (the stored pair wins a race). The private key is stored encrypted with
  `encryptEmailPassword`/`decryptEmailPassword`.

- [ ] **Step 1: Failing tests:** empty table → pair generated, stored (private value ≠ plain key), `source: 'database'`;
  second load returns the same pair; both env set → env pair, table untouched; one env set → database pair;
  two concurrent loads on an empty table → both return the same pair and the table has 2 rows.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; `PushService.isPushConfigured()` becomes true after load.
- [ ] **Step 4:** Tests pass, plus `PushService.test.ts` and the migration runner on a fresh DB.
- [ ] **Step 5:** Commit `feat(push): the backend makes and keeps its own VAPID keys`.

### Task 6: Frontend keeps only allowlisted variables

**Files:**
- Create: `frontend/docker-entrypoint.sh`
- Modify: `frontend/Dockerfile` (copy it, `ENTRYPOINT ["/usr/bin/dumb-init", "--", "/app/docker-entrypoint.sh"]`)
- Test: `deploy/tests/frontend-env.test.mjs`

**Interfaces:**
- Produces: `docker-entrypoint.sh <command...>` — `exec env -i` with only `PATH HOME NODE_ENV PORT HOSTNAME
  INTERNAL_API_URL APP_VERSION TZ NODE_OPTIONS` and names starting `NEXT_PUBLIC_`, plus any extra names the build
  proves the server reads (grep `process.env` in `frontend/src` and `next.config.*`; list them in a comment).

- [ ] **Step 1: Failing test:** spawn `sh frontend/docker-entrypoint.sh printenv` with env
  `{ PATH, PORT: '3001', INTERNAL_API_URL: 'http://backend:3000/api/v1', NEXT_PUBLIC_X: '1', DB_PASSWORD: 's',
  JWT_SECRET: 's', NEXT_SECRET: 's', PORTAL_TOKEN: 's', HOSTNAME_X: 's', SERVICE_URL_FRONTEND: 'https://x' }`;
  output contains `PORT=3001`, `INTERNAL_API_URL=`, `NEXT_PUBLIC_X=1` and none of the others.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (POSIX sh, busybox-compatible).
- [ ] **Step 4:** Test passes; through docker-ops, build the frontend image, run it with `-e DB_PASSWORD=s` and check
  `/proc/1/environ` of the node process has no `DB_PASSWORD` and the home page answers 200.
- [ ] **Step 5:** Commit `fix(frontend): the frontend process sees only the variables it needs`.

### Task 7: Recovery kit

**Files:**
- Create: `backend/src/setup/recoveryKit.ts`, `backend/src/controllers/RecoveryKitController.ts`,
  `backend/src/routes/recoveryKit.routes.ts`, `frontend/src/lib/api/recoveryKit.ts`,
  `frontend/src/components/settings/RecoveryKitCard.tsx`, `frontend/src/components/settings/RecoveryKitBanner.tsx`
- Modify: `backend/src/setup/backupSecrets.ts` (export `secretNames(source)`; `writeSecretsFile` uses it),
  `backend/src/types/access.ts:53-56` (add `'recovery_kit_downloaded'`; add a migration `085_audit_recovery_kit.sql`
  only if `access_audit_log.action` has a CHECK), `backend/src/index.ts` (mount `${apiPrefix}/recovery-kit`),
  `frontend/src/app/dashboard/settings/page.tsx`, the dashboard layout (banner for admins),
  `frontend/src/components/setup/FinishStep.tsx` (optional download)
- Test: `backend/src/setup/__tests__/recoveryKit.test.ts`

**Interfaces:**
- Consumes: `secretNames`, `currentVapidKeys()` (Task 5), `appVersion()` (Task 2), `AuthService` password check.
- Produces: `buildRecoveryKit(env, vapid, now: Date): { fileName: string; content: string; fingerprint: string }` —
  `fileName` `kit-recuperare-YYYY-MM-DD.txt`; content: Romanian header (keep in a password manager and on paper,
  never on the server; how to use it in a restore), `NAME=value` lines in the `backupSecrets` quoting format, the
  VAPID pair as `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`, `APP_VERSION`, date, and a blank "Date S3 (completați de mână)"
  section; `fingerprint` = sha256 of the sorted `NAME=value` lines.
  `POST /api/v1/recovery-kit` (admin, body `{ password }`) → `text/plain` attachment; stores fingerprint in
  `church_settings` key `recovery_kit_fingerprint`; writes audit `recovery_kit_downloaded` with no values.
  `GET /api/v1/recovery-kit/status` (admin) → `{ upToDate: boolean }`.

- [ ] **Step 1: Failing tests:** content has every secret name with its value and no other env value
  (`PATH`, `HOME`); a value `a'b $c d` round-trips through `restore-secrets.sh` parsing (reuse `deploy/tests/restore-kit.mjs`
  helpers if they parse it); wrong password → 401, no settings write, no audit row; right password → 200,
  `Content-Disposition` attachment, audit row without values; status false before, true after, false after
  `JWT_SECRET` changes.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement backend, then the UI: card in Settings ("Kit de recuperare", short explanation, button
  "Descarcă kitul de recuperare", password dialog); banner for admins while `upToDate` is false ("Descărcați kitul
  de recuperare și păstrați-l în afara serverului.", link to Settings); FinishStep offers the same download with a
  "Mai târziu" choice. Plain words, large text.
- [ ] **Step 4:** Tests pass; in the dev stack download a kit, check the banner disappears.
- [ ] **Step 5:** Commit `feat: recovery kit with every secret the app needs`.

### Task 8: compose.coolify.yml in Service mode

**Files:**
- Rewrite: `deploy/compose.coolify.yml` (from the spec's decision 1; placeholders `@@REGISTRY@@` and
  `@@APP_VERSION@@` in `image:` lines and the `APP_VERSION` default; backend env `APP_VERSION: ${APP_VERSION:-@@APP_VERSION@@}`)
- Create: `deploy/coolify-compose.sh` (prints the file with the placeholders replaced from `deploy/release.env`;
  refuses with a Romanian message when `release.env` still has `<` values)
- Rewrite: `deploy/tests/coolify.test.mjs`

- [ ] **Step 1: Verify the generators.** Read Coolify v4's generator for `SERVICE_HEX_*` and `SERVICE_PASSWORD_64_*`
  (in `coollabsio/coolify`, `bootstrap/helpers/`), and confirm on the author's Coolify only if the source is unclear.
  Pick per secret the variable whose output is exactly 64 hex characters for `EMAILKEY` (expected
  `SERVICE_HEX_32`) and at least 64 characters for the others. Write the finding as a comment at the top of the file.
- [ ] **Step 2: Failing test** (`docker compose config` on the output of `coolify-compose.sh` with a fake
  `release.env`): no `@@` left; images are `<registry>/church-app-backend:<version>`; postgres is
  `postgres:17-alpine`; backend env maps exactly `DB_PASSWORD←SERVICE_PASSWORD_64_DBPASSWORD`,
  `JWT_SECRET←SERVICE_HEX_*_JWTSECRET`, `JWT_REFRESH_SECRET←…JWTREFRESH`, `EMAIL_SETTINGS_ENCRYPTION_KEY←…EMAILKEY`,
  `PUBLIC_CERTIFICATE_VERIFICATION_SECRET←…CERTSECRET`, postgres uses the same DB password variable;
  `SERVICE_URL_BACKEND_3000=/api/v1`, `SERVICE_URL_FRONTEND_3001` present, `PUBLIC_URL←SERVICE_URL_FRONTEND`;
  frontend env has no secret variable; no `ports:`; volumes `postgres_data`, `uploads`, `backups`; `release.env`
  with `<registry>` → non-zero exit with a Romanian message.
- [ ] **Step 3:** Run → FAIL. Implement. Remove the Raw-mode text and Traefik labels.
- [ ] **Step 4:** Test passes; `scripts/release/github-release.sh` archive check also asserts
  `deploy/compose.coolify.yml` and `deploy/coolify-compose.sh` are present (extend `github-release.test.mjs`).
- [ ] **Step 5:** Commit `feat(deploy): coolify compose service with generated secrets`.

### Task 9: Bootstrap command

**Files:**
- Create: `deploy/coolify-bootstrap.sh` (sources `deploy/lib.sh` for checks and messages)
- Test: `deploy/tests/coolify-bootstrap.test.mjs` (fakes for `docker`, `curl`, `ufw`, Coolify's installer, like
  `fake-docker.sh`)

**Interfaces:**
- Consumes: `deploy/coolify-compose.sh` (Task 8), `deploy/release.env`.
- Produces: `sudo bash deploy/coolify-bootstrap.sh` and `bash deploy/coolify-bootstrap.sh --print-compose`.
  Steps as spec decision 9: checks (Ubuntu 22.04+/Debian 12+, ≥2 GB RAM warn below 4 GB, ≥20 GB disk, amd64/arm64);
  `read -s` the registry key → `docker login <registry host> --password-stdin`; `read` Coolify admin name/email and
  `read -s` password twice → Coolify's installer with `ROOT_USERNAME`, `ROOT_USER_EMAIL`, `ROOT_USER_PASSWORD` in its
  environment only; if `ufw` is active, allow 22, 80, 443, 8000 and say so; print the compose; print next steps.
  Skips the Coolify install when Coolify already runs (`/data/coolify/source/.env` exists).

- [ ] **Step 1: Failing tests:** not root → refuses; unsupported OS → refuses with a Romanian message; the key and
  the password never appear in the fakes' argv logs or stdout/stderr (only on docker's stdin); installer receives
  the three ROOT_* variables; mismatched password confirmation → asks again; existing Coolify → installer not called;
  `--print-compose` prints the filled file without root.
- [ ] **Step 2:** Run → FAIL. Implement. Next-steps text (Romanian): add the DNS A record first and wait; open
  `http://<ip>:8000`, set the Coolify domain; New Resource → Docker Compose Empty → paste; Backend domain
  `https://<domeniu>/api/v1` + Keep prefixes; Frontend `https://<domeniu>`; Deploy; read the setup code in the Backend
  log (Restart prints a new one).
- [ ] **Step 3:** Tests pass; `shellcheck deploy/coolify-bootstrap.sh deploy/coolify-compose.sh` clean.
- [ ] **Step 4:** Commit `feat(deploy): one-command coolify bootstrap`.

### Task 10: arm64 images in their own workflow

The author's decision (2026-11-10): the existing release workflow stays as it is for Intel/AMD (amd64) and is
renamed so that is clear; a second, similar workflow adds arm64 to an already published version. The version tag
`<image>:X.Y.Z` ends up as one multi-arch image, so the compose files do not change.

**Files:**
- Rename: `.github/workflows/release.yml` → `.github/workflows/release-amd64.yml`, `name: Release (Intel/AMD amd64)`;
  header comment says it publishes amd64 and that arm64 follows with the other workflow. Behaviour unchanged except
  the build passes `--build-arg APP_VERSION` (Task 2).
- Create: `.github/workflows/release-arm64.yml`, `name: Release (ARM arm64)`, `workflow_dispatch` with `version`,
  `runs-on: ubuntu-24.04-arm` (native Arm runner; if the account cannot use it, `ubuntu-latest` with
  `docker/setup-qemu-action` and `timeout-minutes: 120`, the builder records which one worked), same forbidden-terms
  and GHCR login steps, `if: github.ref == 'refs/heads/main'`, `concurrency: release`.
- Create: `scripts/release/release-arm64.sh`, `scripts/release/release-arm64.test.mjs`
- Modify: `docs/RELEASING.md` (both workflows, in order), `deploy/compose.coolify.yml` header comment, `CHANGELOG.md` (remove "amd64 only"), `deploy/COOLIFY.md`
  and `docs/guide/ai/OPERATOR.md` (release section: run the Intel workflow, then the ARM one with the same version)

**Interfaces:**
- Produces: `scripts/release/release-arm64.sh X.Y.Z` — refuses unless tag `vX.Y.Z` exists and both
  `<registry>/church-app-{backend,frontend}:X.Y.Z` exist (published by the Intel workflow); checks out the tag into a
  temporary folder; builds each image with `--platform linux/arm64` and the same OCI labels and build arg; runs
  `scan-image.sh` on both; pushes `:X.Y.Z-arm64` for both; then for each image
  `docker buildx imagetools create -t <image>:X.Y.Z <image>:X.Y.Z <image>:X.Y.Z-arm64` (the amd64 manifest is
  taken from the current `:X.Y.Z`; if `:X.Y.Z` is already multi-arch with arm64, it says so and stops without
  changes). Romanian messages, same style and recovery text as `release.sh`.

- [ ] **Step 1: Failing tests** (fake docker/git like `release.test.mjs`): missing tag → refuses, nothing built;
  missing amd64 image → refuses; happy path → two arm64 builds with `--platform linux/arm64`, two scans, two pushes of
  `-arm64` tags, two `imagetools create` calls in that order; a failed scan → nothing pushed; already multi-arch →
  stops, no push; the workflow file has `name: Release (ARM arm64)` and the renamed one `name: Release (Intel/AMD amd64)`.
- [ ] **Step 2:** Run `node --test scripts/release/` → FAIL. Implement.
- [ ] **Step 3:** Tests pass; `actionlint` (if available) clean on both workflows.
- [ ] **Step 4:** Commit `feat(release): arm64 images from a separate workflow`.

### Task 11: Guides and migration rehearsal

**Files:**
- Rewrite: `deploy/COOLIFY.md` (human guide) and the Coolify parts of `docs/guide/ai/install.md`,
  `docs/guide/ai/backup-restore.md`, `docs/guide/ai/update-rollback.md`, `docs/guide/ai/troubleshooting.md`
- Create: `docs/guide/migrate-existing.md`, `docs/guide/ai/migrate-existing.md`
- Modify: `docs/guide/README.md` (index), `deploy/tests/docs.test.mjs` (new files in its lists),
  `deploy/tests/migrate-existing.sh` (new instance runs from `coolify-compose.sh` output with Postgres 17; the old
  secrets go in as the five variables; checks login, the saved email password decrypts, the passkey row, uploads)
- [ ] **Step 1:** Write `deploy/COOLIFY.md` for a non-technical reader, sections in the order of spec decision 11:
  get the archive with the key; run the bootstrap; DNS first; paste the file; two domains and Keep prefixes; Deploy;
  setup code (Restart for a new one); S3 storage + Database backup of `postgres` + Storage backup of
  `Backend: uploads` (example: Backblaze B2) and restoring each; recovery kit; update and rollback (`APP_VERSION`,
  Redeploy); key replaced → `docker login` again. The AI counterparts give the same steps with exact names, variables
  and failure signs.
- [ ] **Step 2:** Write the migration guide pair from the spec's "Migrating an existing install" (Postgres 17 → 17
  only; old secrets into the five variables before the first deploy; `WEBAUTHN_RP_ID`; duplicate variable names:
  read the running value with `printenv` in the old backend's terminal; keep the old resources stopped for weeks;
  optional old API domain on the new backend).
- [ ] **Step 3:** Update `migrate-existing.sh`; run it through docker-ops → ends with its success line.
- [ ] **Step 4:** `node --test deploy/tests/docs.test.mjs` and `node scripts/release/scan-terms.mjs .` → 0.
- [ ] **Step 5:** Commit `docs: coolify-first guides and migration`.

### Task 12: Real Coolify check (with the author)

- [ ] **Step 1:** Build and push test images for the branch (author approves the push), install on the author's
  Coolify as a separate trial resource following `deploy/COOLIFY.md` word for word; record any step that differs and
  fix the guide. Check: secrets generated, setup code in the log and again after Restart, version in Settings,
  recovery kit download, frontend has no secret in `/proc/1/environ`, Database and Storage backup to S3 run once.
- [ ] **Step 2:** The author deletes the trial resource. Commit guide fixes `docs: coolify guide checked on a real server`.
