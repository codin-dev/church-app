# Release Notice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Administrators and secretaries see a modal when newer versions exist (all missing versions) and, after an update, a "Ce este nou" modal for every version the update went through.

**Architecture:** The release workflow keeps a public Gist file (`church-app-latest.json`, newest 30 releases). The backend fetches it every 12 h into memory, records version changes at startup, and reads the bundled `CHANGELOG.md` for "Ce este nou". One admin/secretary endpoint composes both notices per user; per-user "seen" state is in the database. The frontend shows one modal per page load.

**Tech Stack:** Express/TypeScript, `pg` raw SQL, vitest (backend); Next.js App Router, Tailwind, `node --test` for `.ts` logic (frontend); bash + Node `.mjs` release scripts with `node --test`; GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-03-update-notice-design.md`

## Global Constraints

- Code, identifiers, comments, test titles, docs in English; only end-user text and release-script messages in Romanian (`AGENTS.md`).
- No vendor account, church name or real data in the repo. The feed URL reaches the image only as build arg / env `UPDATE_FEED_URL`; tests use `https://feed.example.com/church-app-latest.json`.
- Feed: `schemaVersion` 1, `releases` newest first, at most 30, file under 100 KB; each `version` matches `^\d+\.\d+\.\d+$`, each `notes` a string under 20 KB; whole response refused above 200 KB.
- Fetch 60 s after start, then every 12 h, `.unref()`, 10 s timeout. Errors are logged as warnings, never thrown, never shown.
- Newer = both `X.Y.Z` and strictly greater. `APP_VERSION` `dev` or `source-…` → no notices at all.
- Roles allowed: `admin`, `secretary`. Nothing for other roles.
- Notes rendered as text only (no HTML, no markdown renderer).
- Files under ~300-400 lines. `node scripts/release/scan-terms.mjs .` reports 0 matches before every commit.
- Romanian copy, exact: „Versiune nouă disponibilă: {v}”, „Versiunea instalată: {v}”, „({n} în urmă)”, „… și alte versiuni mai vechi”, „Actualizarea o face persoana care a instalat aplicația pe server.”, „Ce este nou în versiunea {v}”, „Ați trecut de la versiunea {a} la {b}”, „Am înțeles”.

## Review Focus

- Feed with a malformed entry among good ones (bad version, notes not a string): the bad entry is dropped, the rest still work. → Task 1 test.
- Rollback (1.5.0 → 1.4.1) or restart on the same version: no "Ce este nou", no duplicate history row. → Task 2 test.
- User dismissed 1.5.0, then 1.6.0 is published: notice comes back listing 1.6.0 and 1.5.0. → Task 4 test.
- `POST seen` with a version other than the one currently shown (stale tab, forged body): 400, nothing written. → Task 4 test.
- Feed unreachable at start and the first fetch never succeeds: endpoint answers `updateAvailable: null`, no error. → Task 3 test.

---

### Task 1: Version, feed and changelog parsing (backend, pure)

**Files:**
- Create: `backend/src/services/releaseNotice/versions.ts`, `feed.ts`, `changelog.ts`
- Test: `backend/src/services/releaseNotice/__tests__/versions.test.ts`, `feed.test.ts`, `changelog.test.ts`

**Interfaces:**
- Produces:
  - `isReleaseVersion(v: string): boolean`
  - `compareVersions(a: string, b: string): number` (negative/0/positive; both must be release versions)
  - `type FeedRelease = { version: string; publishedAt: string; notes: string }`
  - `parseFeed(body: string): FeedRelease[] | null` — null when the whole document is invalid (not JSON, over 200 KB, `schemaVersion !== 1`, `releases` not an array); otherwise valid entries only, sorted newest first, at most 30
  - `type ChangelogSection = { version: string; notes: string }`
  - `parseChangelog(text: string): ChangelogSection[]` — every `## [X.Y.Z]` section (Unreleased ignored), newest first, blank lines removed, trimmed

- [ ] **Step 1: Write failing tests**
  - `compareVersions('1.10.0', '1.9.3') > 0`; `compareVersions('1.4.1','1.4.1') === 0`; `isReleaseVersion('dev') === false`, `isReleaseVersion('source-abc') === false`, `isReleaseVersion('1.4') === false`.
  - `parseFeed` returns null for `'nope'`, for `{"schemaVersion":2,"releases":[]}`, for a 200 001-byte string; drops `{version:'1.x'}` and `{notes: 5}` entries but keeps the valid neighbours; ignores unknown fields such as `requiresFrom`; caps 35 valid entries to 30 newest; drops notes of 20 001 chars.
  - `parseChangelog` on a fixture with `## [Unreleased]`, `## [1.5.0] - 2026-12-02`, `## [1.4.1] - …` returns `[{version:'1.5.0',…},{version:'1.4.1',…}]` with the bullet text only.
- [ ] **Step 2: Run** `cd backend && npx vitest run src/services/releaseNotice` — FAIL (modules missing).
- [ ] **Step 3: Implement** the three modules. `parseChangelog` matches headings with `/^## \[(\d+\.\d+\.\d+)\]/`.
- [ ] **Step 4: Run** the same command — PASS.
- [ ] **Step 5: Commit** `feat(release-notice): parse versions, the update feed and the changelog`

### Task 2: Migration, repository and version history at startup

**Files:**
- Create: `backend/migrations/091_release_notices.sql`, `backend/src/repositories/ReleaseNoticeRepository.ts`
- Modify: `backend/seeds/coverage.ts` (two `INTENTIONALLY_EMPTY` entries), `backend/src/index.ts` (call after DB is connected, before `app.listen`)
- Test: `backend/src/repositories/__tests__/ReleaseNoticeRepository.test.ts` (real DB, same setup as `backend/src/access/__tests__/leaderRoleOnClaim.test.ts`)

**Interfaces:**
- Consumes: `isReleaseVersion`, `compareVersions` (Task 1)
- Produces:
  - SQL: `app_version_history (id SERIAL PK, version TEXT NOT NULL, previous_version TEXT, started_at TIMESTAMPTZ NOT NULL DEFAULT now())`; `release_notice_seen (user_id INT REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('update_available','whats_new')), version TEXT NOT NULL, seen_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, kind))`
  - `ReleaseNoticeRepository.recordRunningVersion(version: string): Promise<void>` — inserts only when `version` is a release version and differs from the newest row's `version`
  - `ReleaseNoticeRepository.lastUpgrade(current: string): Promise<{ from: string | null }>` — newest row for `current`; `from` is its `previous_version` only when that is a release version **lower** than `current`, else null
  - `ReleaseNoticeRepository.seen(userId: number): Promise<{ updateAvailable: string | null; whatsNew: string | null }>`
  - `ReleaseNoticeRepository.markSeen(userId: number, kind: 'update_available' | 'whats_new', version: string): Promise<void>` (upsert)
  - `recordRunningVersionOnStart(): Promise<void>` exported from the repository module; logs and swallows errors

- [ ] **Step 1: Write failing tests**: first start → one row, `previous_version` null, `lastUpgrade('1.5.0').from === null`; same version again → still one row; `1.2.0` then `1.5.0` → `from === '1.2.0'`; `1.5.0` then `1.4.1` (rollback) → `lastUpgrade('1.4.1').from === null`; `dev` → no row; `markSeen` twice keeps one row with the last version; deleting the user removes its rows.
- [ ] **Step 2: Run** `cd backend && REQUIRE_PG=1 npx vitest run src/repositories/__tests__/ReleaseNoticeRepository.test.ts` — FAIL.
- [ ] **Step 3: Implement** migration, repository, coverage reasons (`app_version_history: 'written at startup when the running version changes'`, `release_notice_seen: 'written when an administrator or secretary closes a release notice'`), and the startup call in `index.ts` next to the other startup steps (never stops the server).
- [ ] **Step 4: Run** the test — PASS; also `cd backend && npx tsx seeds/coverage.ts` (or the project's coverage command from `backend/seeds/README.md`) reports no missing table.
- [ ] **Step 5: Commit** `feat(release-notice): remember the running version and who saw which notice`

### Task 3: Update feed fetcher

**Files:**
- Create: `backend/src/services/releaseNotice/UpdateFeedService.ts`
- Modify: `backend/src/index.ts` (`startUpdateFeed()` next to `startOidcPurge()`)
- Test: `backend/src/services/releaseNotice/__tests__/UpdateFeedService.test.ts`

**Interfaces:**
- Consumes: `parseFeed`, `FeedRelease` (Task 1)
- Produces:
  - `feedUrl(env = process.env): string | null` — trimmed `UPDATE_FEED_URL`, null when empty/unset or not `https://`
  - `class UpdateFeedService { constructor(deps: { url: string | null; fetch?: typeof fetch; logger?: Pick<Logger,'warn'> }); refresh(): Promise<void>; releases(): FeedRelease[] }` — `releases()` returns the last good result (`[]` before any)
  - `updateFeed: UpdateFeedService` (singleton built from `feedUrl()`), `startUpdateFeed(): void` (60 s timeout, 12 h interval, both `.unref()`; no-op when url is null)

- [ ] **Step 1: Write failing tests** with a stubbed `fetch`: good body → `releases()` has the entries; then a 500 → previous entries kept and `warn` called once; then invalid JSON → kept; fetch that never resolves → aborted after 10 s (use fake timers), no throw; `url: null` → `refresh()` makes no request; `feedUrl({UPDATE_FEED_URL:'http://x'}) === null`, `feedUrl({UPDATE_FEED_URL:''}) === null`.
- [ ] **Step 2: Run** `cd backend && npx vitest run src/services/releaseNotice/__tests__/UpdateFeedService.test.ts` — FAIL.
- [ ] **Step 3: Implement** with `AbortSignal.timeout(10_000)`; read the body as text and check length before `parseFeed`. Request header `User-Agent: church-app-update-check` only.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(release-notice): fetch the update feed every 12 hours`

### Task 4: Release notice service and routes

**Files:**
- Create: `backend/src/services/releaseNotice/ReleaseNoticeService.ts`, `backend/src/services/releaseNotice/bundledChangelog.ts`
- Modify: `backend/src/access/checks.ts` (`SECRETARY_ROLE = 'secretary'`, `isAdminOrSecretary(user)`), `backend/src/middleware/auth.ts` (`requireAdminOrSecretary`, message „Doar administratorii și secretarii au acces aici”), `backend/src/routes/system.routes.ts`
- Test: `backend/src/services/releaseNotice/__tests__/ReleaseNoticeService.test.ts`, extend `backend/src/routes/__tests__/system.test.ts`

**Interfaces:**
- Consumes: Tasks 1-3
- Produces:
  - `bundledChangelog(): ChangelogSection[]` — reads `changelog/CHANGELOG.md` next to `dist/` once (path from `__dirname`), `[]` when missing
  - `type ReleaseNotice = { current: string; updateAvailable: { latest: string; missing: FeedRelease[]; olderVersionsOmitted: boolean } | null; whatsNew: { from: string | null; versions: ChangelogSection[] } | null }`
  - `class ReleaseNoticeService { constructor(deps: { current: string; feed: () => FeedRelease[]; changelog: () => ChangelogSection[]; repo: Pick<ReleaseNoticeRepository,'lastUpgrade'|'seen'|'markSeen'> }); forUser(userId: number): Promise<ReleaseNotice>; markSeen(userId: number, kind: 'update_available'|'whats_new', version: string): Promise<boolean> }` — `markSeen` returns false (nothing written) unless `version` equals the newest version `forUser` would show for that kind right now
  - Routes (`authenticate, requireAdminOrSecretary`): `GET /system/release-notice` → `{ success: true, data: ReleaseNotice }`; `POST /system/release-notice/seen` body `{ kind, version }` → 204, or 400 „Notificarea nu mai este actuală” when `markSeen` is false or the body is invalid. `GET /system/version` (admin only, unchanged access) adds `latest: string | null`.

Rules `forUser` implements (spec §4):
- `missing` = feed entries newer than `current`, newest first; `updateAvailable` null when empty or when `seen.updateAvailable === missing[0].version`. `olderVersionsOmitted` = the feed holds 30 entries and even its oldest is newer than `current` (`compareVersions(oldestInFeed, current) > 0`): versions in between may have been cut off.
- `whatsNew`: lower bound = the greater of `seen.whatsNew` and `lastUpgrade(current).from` (each only if a release version below `current`); versions = changelog sections with `lower < v <= current`; when no lower bound, only the section for `current`. Null when the list is empty or `seen.whatsNew === current`.
- Not a release version `current` → both null.

- [ ] **Step 1: Write failing service tests** (fake repo, fake feed): 1.2.0 with feed [1.5.0,1.4.1,1.3.0] → `missing` versions `['1.5.0','1.4.1','1.3.0']`; seen update 1.5.0 → null; then feed gains 1.6.0 → `missing` `['1.6.0','1.5.0','1.4.1','1.3.0']`; upgrade 1.2.0→1.5.0 with changelog 1.5.0/1.4.1/1.3.0/1.2.0 → whatsNew versions `['1.5.0','1.4.1','1.3.0']`, `from: '1.2.0'`; no upgrade row → only `['1.5.0']`; seen whatsNew 1.5.0 → null; `current: 'dev'` → both null; `markSeen(…,'update_available','1.4.1')` while latest is 1.5.0 → false and repo not called.
- [ ] **Step 2: Write failing route tests** in `system.test.ts`: GET release-notice 401 without token, 403 for `['member']`, 200 for `['secretary']` and `['admin']`; POST seen 400 for `{kind:'other'}`.
- [ ] **Step 3: Run** `cd backend && npx vitest run src/services/releaseNotice src/routes/__tests__/system.test.ts` — FAIL.
- [ ] **Step 4: Implement**; the route module builds the service from `appVersion()`, `updateFeed.releases`, `bundledChangelog`, and a `ReleaseNoticeRepository`.
- [ ] **Step 5: Run** — PASS.
- [ ] **Step 6: Commit** `feat(release-notice): tell administrators and secretaries about new and installed versions`

### Task 5: Image build — feed URL and bundled changelog

**Files:**
- Modify: `backend/Dockerfile` (after line 53: `ARG UPDATE_FEED_URL=` / `ENV UPDATE_FEED_URL=$UPDATE_FEED_URL`; builder: `RUN mkdir -p changelog && if [ -f CHANGELOG.md ]; then cp CHANGELOG.md changelog/; fi`; runtime: `COPY --from=builder /app/changelog ./changelog`), `backend/.dockerignore` (`!CHANGELOG.md` after `*.md`), `scripts/release/release.sh` (copy `$work/src/CHANGELOG.md` to `$work/src/backend/` and pass `--build-arg "UPDATE_FEED_URL=${UPDATE_FEED_URL:-}"` on the backend build), `scripts/release/release-arm64.sh` (same, for the backend image only), `.github/workflows/release-amd64.yml` and `release-arm64.yml` (`UPDATE_FEED_URL: ${{ vars.UPDATE_FEED_URL }}` in the build step env)
- Test: extend `scripts/release/release.test.mjs` and `release-arm64.test.mjs`

- [ ] **Step 1: Write failing tests**: with `UPDATE_FEED_URL=https://feed.example.com/church-app-latest.json`, the fake `docker` log for the backend build contains that `--build-arg` and the backend context contains `CHANGELOG.md`; without the env, the arg is `UPDATE_FEED_URL=` (empty) and the build still runs.
- [ ] **Step 2: Run** `node --test scripts/release/release.test.mjs scripts/release/release-arm64.test.mjs` — FAIL.
- [ ] **Step 3: Implement** the changes above. A missing `UPDATE_FEED_URL` in the scripts prints a warning in Romanian („UPDATE_FEED_URL lipsește: imaginea nu va anunța versiunile noi.”) and continues.
- [ ] **Step 4: Run** — PASS. Then `docker build backend` locally (via the docker-ops agent) and check `/app/changelog/` exists and is empty when built from `backend/` alone.
- [ ] **Step 5: Commit** `build(release-notice): bake the feed address and the changelog into the backend image`

### Task 6: Publishing the feed

**Files:**
- Create: `scripts/release/update-feed.mjs`, `scripts/release/update-feed.test.mjs`
- Modify: `.github/workflows/release-arm64.yml` (last step before "Remove the private list"), `docs/RELEASING.md` (new section "Update feed")

**Interfaces:**
- Consumes: `sectionLines` from `scripts/release/changelog.mjs`
- Produces:
  - `addRelease(feed: object | null, entry: {version, publishedAt, notes}): object` — throws (Romanian message) when `entry.version` is lower than the feed's newest; replaces an entry with the same version; keeps the newest 30; returns `{ schemaVersion: 1, releases }`
  - CLI: `node scripts/release/update-feed.mjs <X.Y.Z>` with env `UPDATE_FEED_GIST_ID`, `GH_TOKEN`: reads `gh api gists/<id>` → file `church-app-latest.json`; notes from `git show v<X.Y.Z>:CHANGELOG.md`; `publishedAt` from `gh release view v<X.Y.Z> --json publishedAt`; writes to a temp dir, runs `scan-terms.mjs` on it and stops on a match; `gh api --method PATCH gists/<id> --input -`. Missing env → exit 1 with a Romanian message naming the secret/variable.

- [ ] **Step 1: Write failing tests**: `addRelease(null, e)` → one entry; adding 1.6.0 to a 30-entry feed keeps 30 with 1.6.0 first; re-adding 1.5.0 replaces it in place; adding 1.4.0 when newest is 1.5.0 throws; CLI with a fake `gh` (pattern from `github-release.test.mjs`) and a repo fixture tagged `v1.5.0` sends a PATCH body whose `files["church-app-latest.json"].content` parses to a feed with 1.5.0 first; CLI exits 1 without `UPDATE_FEED_GIST_ID`.
- [ ] **Step 2: Run** `node --test scripts/release/update-feed.test.mjs` — FAIL.
- [ ] **Step 3: Implement**; workflow step env `GH_TOKEN: ${{ secrets.UPDATE_FEED_TOKEN }}`, `UPDATE_FEED_GIST_ID: ${{ vars.UPDATE_FEED_GIST_ID }}`, `run: node scripts/release/update-feed.mjs "$VERSION"`. `RELEASING.md`: the Gist, the secret (classic token, `gist` scope only, with expiry), the two variables, rerunning the script locally with `gh auth` when the step fails, and that another app uses its own Gist and `<app>-latest.json`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `ci(release-notice): publish each release to the update feed`

### Task 7: Frontend — modal and settings card

**Files:**
- Create: `frontend/src/lib/releaseNotice.ts`, `frontend/src/lib/releaseNotice.test.ts`, `frontend/src/components/releaseNotice/ReleaseNoticeModal.tsx`, `frontend/src/components/releaseNotice/ReleaseNotesList.tsx`
- Modify: `frontend/src/lib/api/system.ts` (`getReleaseNotice()`, `markReleaseNoticeSeen(kind, version)`, `getVersion()` returns `{ version, latest }`), `frontend/src/components/settings/VersionInfo.tsx`, `frontend/src/app/dashboard/layout.tsx` (mount next to `RecoveryKitBanner`)

**Interfaces:**
- Consumes: the `ReleaseNotice` JSON shape from Task 4
- Produces (in `releaseNotice.ts`):
  - `type NoteBlock = { kind: 'list'; items: string[] } | { kind: 'paragraph'; text: string }`
  - `noteBlocks(notes: string): NoteBlock[]` — consecutive `- ` lines become one list (prefix removed), other lines paragraphs
  - `versionsBehind(n: number): string` — `'1 versiune'`, `'2 versiuni'`, `'19 versiuni'`, `'20 de versiuni'`, `'101 versiuni'` (Romanian „de” rule: n % 100 is 0 or ≥ 20)
  - `formatReleaseDate(iso: string): string` — `'2 decembrie 2026'` (`Intl.DateTimeFormat('ro-RO', { day:'numeric', month:'long', year:'numeric', timeZone:'Europe/Bucharest' })`)
  - `noticeToShow(n: ReleaseNotice): { kind: 'whats_new' | 'update_available'; version: string } | null` — whatsNew first, else updateAvailable

- [ ] **Step 1: Write failing tests** in `releaseNotice.test.ts` for the four functions with the values above, plus `noteBlocks('a\n- b\n- c\nd')` → paragraph, list[b,c], paragraph.
- [ ] **Step 2: Run** `cd frontend && node --test src/lib/releaseNotice.test.ts` — FAIL.
- [ ] **Step 3: Implement** `releaseNotice.ts`, then the components: the modal renders only when `useAuth().user.roles` includes `admin` or `secretary`, fetches once on mount, shows the notice from `noticeToShow`, follows the layout and copy in the spec §5 (newest version open, older in `<details>`; „(… în urmă)” only when more than one version is missing; „Ați trecut de la versiunea …” only when `whatsNew.from` is set and more than one version is listed). „Am înțeles” calls `markReleaseNoticeSeen` and closes, even if that call fails. Dialog with `role="dialog"`, `aria-modal`, focus on the button, Escape closes without marking seen. Text size `text-lg`, like `VersionInfo`. `VersionInfo` adds „Versiune nouă disponibilă: {latest}” when `latest` is set.
- [ ] **Step 4: Run** `cd frontend && npm test && npx tsc --noEmit` — PASS.
- [ ] **Step 5: Check in the browser** (local stack, ports from the dev seed): log in as admin and as a secretary with `UPDATE_FEED_URL` pointing at the real Gist and `APP_VERSION=1.4.1` → modal lists 1.5.0; „Am înțeles” → gone after reload; as a member → no request is made.
- [ ] **Step 6: Commit** `feat(release-notice): show administrators and secretaries what is new`

### Task 8: Changelog, deploy docs, final checks

**Files:**
- Modify: `CHANGELOG.md` (one line under `## [Unreleased]`), `deploy/COOLIFY.md` and the install guide where env variables are listed (`UPDATE_FEED_URL=` empty turns the check off; the server needs outbound HTTPS to `gist.githubusercontent.com`)

- [ ] **Step 1:** CHANGELOG line: "Administrators and secretaries see when a new version is available and, after an update, what changed in every version since the previous one. The server checks a public file on GitHub twice a day; set `UPDATE_FEED_URL` to an empty value to turn this off."
- [ ] **Step 2:** Run all checks: `cd backend && REQUIRE_PG=1 npm test && npx tsc --noEmit`; `cd frontend && npm test && npx tsc --noEmit`; `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`; `node scripts/release/scan-terms.mjs .` → 0 matches.
- [ ] **Step 3:** `/security-review` on the branch; fix confirmed findings.
- [ ] **Step 4: Commit** `docs(release-notice): changelog and how to turn the check off`
