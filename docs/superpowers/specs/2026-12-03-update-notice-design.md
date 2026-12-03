# Update notice for administrators and secretaries

Date: 2026-12-03 · Status: draft, waiting for approval

## Intent

Every church runs its own copy of the app and updates it when someone changes `APP_VERSION`. Today nobody
in a church learns that a new version exists unless the vendor tells them. We want the app itself to say so:
when a new release is published, administrators and secretaries see a modal with the new version and what
changed. After the church updates, they see once what the new version brought.

It must work **with no setup on the church's side**: no key, no environment variable to fill in. Once a church
installs the version that contains this feature, every later release is announced on its own.

## Goals

- Users with the `admin` or `secretary` role see a modal **"Versiune nouă disponibilă"** when a newer release
  than the installed one exists, with the release notes.
- After an update, the same users see once a **"Ce este nou"** modal with the notes of the installed version.
- Each modal is shown once per user per version; "Am înțeles" closes it for good for that version.
- The Settings card "Despre aplicație" (`VersionInfo`) also shows the newer version when there is one.
- No new repository, no key in the app, no change to how churches install or update.

## Non-goals

- Updating the app from inside the app (one-click update). The modal only informs.
- Notices for other roles, emails or push notifications about releases.
- Telling the vendor which churches run which version (no telemetry; the app only downloads a file).

## Anti-goals

- A failed check must never show an error, slow a page, or block login. If the feed cannot be read, nothing
  is shown.
- Nothing in the repository may name the vendor's GitHub account or the church the app started from: the
  feed address reaches the image as a build argument, like `REGISTRY`.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| Webhooks from GitHub to each install | Needs every install reachable from the internet and a list of client domains kept by the vendor (a leak risk) | Rejected |
| Releases API with an `UPDATE_CHECK_TOKEN` per church | Every church must add a key to its environment; the key can read the source code | Rejected: churches would not set it up |
| Reuse the registry key already on the server | The key would have to be mounted into the backend container; it can read the source; hard in Coolify | Rejected |
| **Public Gist with `church-app-latest.json`, updated by the release workflow** | A Gist is technically a small git repository and the notes become public (they are already the installer-facing CHANGELOG text and pass the forbidden-terms scan) | **Chosen** |

## Design

### 1. The feed: `church-app-latest.json` in a public Gist

One public Gist, owned by the vendor account, holds a single file `church-app-latest.json`: (the file name carries the app name: another app gets its own Gist with its own `<app>-latest.json`, so histories and addresses stay apart)

```json
{
  "schemaVersion": 1,
  "version": "1.5.0",
  "publishedAt": "2026-12-10T14:03:00Z",
  "notes": "- First line of the CHANGELOG section.\n- Second line."
}
```

`notes` is the `## [X.Y.Z]` section of `CHANGELOG.md`, cut the same way `scripts/release/github-release.sh`
cuts it today (share the extraction rather than copying the awk).

Apps read it from `https://gist.githubusercontent.com/<owner>/<gist-id>/raw/church-app-latest.json`: no key and no
API rate limit. GitHub may cache the raw file for a few minutes, which is fine.

### 2. Publishing the feed (release workflow)

- New script `scripts/release/publish-update-feed.sh <X.Y.Z>`: checks the tag exists, extracts the CHANGELOG
  section from the tag, writes `church-app-latest.json`, runs `scan-terms.mjs` on it and refuses to publish on a match,
  then updates the Gist with `gh api --method PATCH gists/<id>`. Env: `UPDATE_FEED_GIST_ID`, `GH_TOKEN`.
  Messages to the person releasing are in Romanian, like the other release scripts.
- **Release 3: ARM (arm64)** gets a last step that runs it, because only then do both the amd64 and the arm64
  images exist. Secret `UPDATE_FEED_TOKEN` (classic token with only the `gist` scope) and repository variable
  `UPDATE_FEED_GIST_ID`. A missing secret or variable fails the step with a clear message. The images are
  already published by then, and the script can be run locally as a fallback (documented in
  `docs/RELEASING.md`).
- The feed never goes backwards: the script refuses a version lower than the one already in the Gist.
- Tests in `scripts/release/publish-update-feed.test.mjs`, in the style of the existing ones (`gh` stubbed).

### 3. How the image learns the feed address

- New build argument `UPDATE_FEED_URL` in the backend Dockerfile, turned into an env default, like
  `APP_VERSION`. `release.sh` and `release-arm64.sh` pass it from the environment; the workflows set it from
  a repository variable `UPDATE_FEED_URL`. Local builds have none, so the check is off in development.
- At runtime the env var `UPDATE_FEED_URL` overrides the baked value; setting it to an empty value turns the
  check off (for a church that blocks outbound traffic). This goes in the deploy guides, not in the
  required setup.

### 4. Backend

- `UpdateCheckService` (`backend/src/services/`): fetches the feed 1 minute after start and then every
  12 hours (`setInterval(...).unref()`, like the existing daily purge in `index.ts`), with a 10 s timeout.
  It validates the JSON (`schemaVersion` 1, `version` is `X.Y.Z`, `notes` a string under 20 KB) and keeps the
  last good result in memory. Errors are logged as a warning, never thrown. No table for the feed: after a
  restart it is fetched again.
- A version counts as newer only when both are `X.Y.Z` and the feed's is strictly greater. With
  `APP_VERSION=dev` or a `source-…` version nothing is offered.
- **"Ce este nou"**: the backend build context is `backend/`, so the root `CHANGELOG.md` is not in it.
  `release.sh` and `release-arm64.sh` copy it into the backend source tree before `docker build`, and the
  Dockerfile copies it into the image when present. Builds from source without it (local, `compose.source.yml`)
  simply have no "Ce este nou". At start the section for the installed version is read once. No network involved.
- Migration `091_release_notice_seen.sql`: table `release_notice_seen (user_id, kind, version, seen_at)`,
  primary key `(user_id, kind)`, `kind` in (`'update_available'`, `'whats_new'`), `ON DELETE CASCADE` on the
  user. Seeder: `INTENTIONALLY_EMPTY` (state created by use, not reference data).
  First run after the update: users who already exist would otherwise all get "Ce este nou" for the version
  that introduces the feature. That is wanted: it is the first time they see it.
- Routes in `system.routes.ts`, behind `authenticate` and a new `requireAdminOrSecretary` (role check, like
  `requireAdmin`):
  - `GET /api/system/release-notice` returns
    `{ current, updateAvailable: {version, publishedAt, notes} | null, whatsNew: {version, notes} | null }`,
    where each part is `null` if there is nothing or the user already saw that version.
  - `POST /api/system/release-notice/seen` with `{ kind, version }`: upsert into `release_notice_seen`.
    The version is validated as `X.Y.Z` and must be the one the server would show right now.
- `GET /api/system/version` stays admin-only and also returns `latest` (or `null`) for the Settings card.

### 5. Frontend

- `ReleaseNoticeModal` mounted in `app/dashboard/layout.tsx` next to `RecoveryKitBanner`. It calls the API
  only when the signed-in user has the `admin` or `secretary` role, once per page load.
- When both notices apply, "Ce este nou" comes first and the update notice on the next page load.
- Content (Romanian, large text, plain words):

  ```
  ┌──────────────────────────────────────────┐
  │ Versiune nouă disponibilă: 1.5.0         │
  │ Versiunea instalată: 1.4.2               │
  │                                          │
  │ Ce aduce:                                │
  │  • …first line of the notes…             │
  │  • …                                     │
  │                                          │
  │ Actualizarea o face persoana care a      │
  │ instalat aplicația pe server.            │
  │                          [ Am înțeles ]  │
  └──────────────────────────────────────────┘
  ```

  "Ce este nou în versiunea 1.5.0" uses the same layout without the last paragraph.
- The notes are shown as text: lines starting with `- ` become a list, everything else a paragraph. No HTML
  and no markdown renderer, so nothing from the feed can inject markup. Long notes scroll inside the modal.
- `VersionInfo` shows "Versiune nouă disponibilă: X.Y.Z" under the installed version when `latest` is set.

### 6. Security and privacy

- The feed is untrusted input: validated strictly, rendered as text, size-limited.
- The only outbound request is a GET for a public file; it carries no church data. GitHub sees the
  server's IP address, which every image pull already shows it.
- The new routes are restricted to admin and secretary; the `seen` route only writes the caller's own row.

## Delivery

- One PR into `dev`, with a CHANGELOG line under `## [Unreleased]` for installers: the app now announces new
  versions to administrators and secretaries, and `UPDATE_FEED_URL=` (empty) turns that off.
- `docs/RELEASING.md`: creating the Gist once, the secret, the two variables, the local fallback.
- Tests: backend unit tests for version comparison, feed validation and the service with fetch stubbed;
  route tests for roles and the `seen` upsert; frontend tests for the modal (roles, order, "Am înțeles",
  notes rendering); release script tests.

## Calls made without asking (check these)

- 12-hour check interval; first check 1 minute after start.
- Feed published by Release 3 (ARM), not Release 2.
- Seen state stored per user in the database, not in the browser, so it follows the user across devices.
- "Ce este nou" shown even for the version that introduces the feature.
- No link in the modal to update instructions: the guides are in the private repository; the modal says who
  does the update instead.
- The feed address is baked in at build time from a repository variable, so the vendor account name stays
  out of the repository.
