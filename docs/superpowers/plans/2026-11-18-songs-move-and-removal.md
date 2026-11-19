# Songs Move and Removal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the one existing install's songs and categories into the songs hub, once, then remove the old songs
module from church-app in one release. After that, "Cântări" opens the hub.

**Architecture:** The work spans three places, each landing on its own:
1. **songs-hub (Task 1):** `/login?client=<client_id>`. church-app knows its OIDC `client_id` and the hub's address,
   but not its tenant slug, and the hub finds the tenant by `tenants.client_id`. This lands as its own PR in songs-hub.
2. **A one-off move kit outside every repository (Task 2):**
   - lives in `~/apps/songs-move/`, with its own `package.json` (only `pg`) and tests;
   - **step 1:** a `psql` command in church-app's database container writes the songs and categories to one JSON
     file, which is also the separate songs export the spec asks for as a backup;
   - **step 2:** `move.mjs`, copied into the hub backend container, reads that file and writes into one tenant.
     It has a `--dry-run`, and does all its writes in a single transaction.
3. **church-app (Tasks 3–4), one PR into `dev`:**
   - removes all old songs code;
   - drops the tables with migration 090;
   - adds the hub link behind the "Cântări" menu.

   The PR is **merged only after the author confirms that the songs were moved and checked in the hub** (spec,
   "Moving existing songs", step 4).

**Tech Stack:**
- church-app: Express/TypeScript, raw `pg`, Jest/Vitest as the repo uses, Next.js App Router;
- songs-hub: Express 5, Vitest;
- the move kit: Node ESM, `pg` (latest), and `node:test` with a throwaway PostgreSQL 14 from the local binaries.

**Spec:** `docs/superpowers/specs/2026-11-16-songs-hub-design.md` in songs-hub ("Moving existing songs",
"church-app changes"); ROADMAP row 6 in songs-hub. The user's decisions of 2026-11-18:
- **Where the move script lives:** outside every repository, in its own folder. It never enters a repository.
- **How the move runs:** in two steps, with a file in between (an export with `psql`, then the import script inside
  the hub container, `--dry-run` first).
- **The "Cântări" menu:**
  - **Connected:** it opens the hub in the same tab, and the person is signed in automatically.
  - **Not connected:** only a church-app administrator (the one who can connect the hub) sees it, and it leads to the
    hub settings page. Everyone else does not see it until the hub is connected.

## Global Constraints

- **Language and copy:**
  - code, identifiers, comments, docs and commits are in English;
  - user-facing text and the messages the move script prints to the person running it are in Romanian, informal "tu".
- **No leaks:**
  - never name a real church, person, town or domain, in any repository or in the move kit;
  - fixtures use invented songs only;
  - `node scripts/release/scan-terms.mjs .` reports 0 matches before every commit in church-app and in songs-hub.
- **What stays in church-app:**
  - singing groups and their schedules ("Trupe Cântări", "Programări Cântări", `singing_groups*`, "Programările mele");
  - the schedules AI chat (`ScheduleAIController`, `AIChatService`, `AIChatPanel`);
  - the permissions `view_songs`, `manage_songs` and `manage_song_categories`, and the `songs` access zone and
    module. The OIDC `songs` claim is built from them.
- **What goes from church-app:**
  - every songs page, route, controller, service and repository;
  - the ChordPro parser, renderer and editors, transpose and chord numbering, the songs PDF and its template, and
    the OpenSong and ChordPro export and import;
  - the songs AI chat and its tools;
  - the service playlists;
  - the `new_record_days_songs` setting;
  - the `/dashboard/songs/members` helper page.
- **Migration 090 drops:**
  - the tables `service_playlist_songs`, `service_playlists`, `songs` and `song_categories`, in that order, with
    their triggers and indexes;
  - the `audit_log` rows of the entities `song` and `song_category`;
  - the `ai_chat_messages` rows of the songs AI chat modules;
  - the `new_record_days_songs` settings row.

  It is idempotent (`IF EXISTS`).
- **`SONGS_HUB`:** the flag goes. Hub settings and the OIDC provider are always mounted. The provider still answers
  404 until an administrator connects a hub, as `mountOidc.ts` already does for the "not connected" case.
- **Branches:**
  - church-app: everything on `feat/songs-hub-only`, one PR into `dev`, merged with squash; CI must be green;
  - every church-app PR that changes `backend/`, `frontend/` or `deploy/` adds one line under `## [Unreleased]` in
    `CHANGELOG.md`;
  - songs-hub: Task 1 on `feat/login-by-client`, its own PR into `dev`.
- **Size:** files stay under about 300–400 lines.

## Review Focus

- **A song deleted in church-app (`deleted = true`):** it is not exported and not moved.
- **Running the move twice, or into a tenant that already has songs:** refused before any write, with a clear
  message. Nothing is half-written.
- **Category names that differ only in case or spaces from the hub's default categories** (`închinare ` against
  `Închinare`): they map to the existing hub category, and no duplicate is created.
- **Creation dates:** a moved song keeps its `created_at` and `updated_at`, so the whole library does not show as
  "new" in the hub.
- **A singing group schedule screen after the removal:** "Programări Cântări", "Trupe Cântări" and "Programările mele"
  still load. Nothing there imported a removed module.

---

### Task 1 (songs-hub): sign in by client id

**Files (in `~/apps/songs-hub`, branch `feat/login-by-client` from `dev`):**
- Modify:
  - `backend/src/church/churchAuth.routes.ts` (or the login start handler it uses);
  - `backend/src/tenants/TenantRepository.ts` (`findByClientId`);
  - `frontend/src/app/login/page.tsx` (pass `client` through like `church`).
- Test: the church login tests in `backend/src/church/__tests__/`

**Interfaces:**
- **Produces:**
  - `GET /login?client=<client_id>` on the frontend, and `GET /api/v1/auth/login?client=<client_id>` on the backend;
  - both behave exactly as `?church=<slug>` does for the tenant whose `client_id` matches;
  - an unknown or suspended client gets the same answer as an unknown or suspended church;
  - when both `church` and `client` are given, `church` wins.

- [ ] **Step 1: Write the failing tests:**
  - a known client id starts the same OIDC redirect as its slug, with the same issuer and client;
  - an unknown client id and a suspended tenant's client id each give the unknown-church answer;
  - a client id longer than 200 characters or with control characters → the unknown-church answer, with no lookup.
- [ ] **Step 2: Run them to see them fail:** `cd backend && REQUIRE_PG=1 npx vitest run src/church`
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run the backend and frontend suites, both `tsc` checks and `next build`.** All pass.
- [ ] **Step 5: Commit** `feat(auth): sign in through the church's client id`

### Task 2 (move kit): export and move, outside every repository

**Files (in `~/apps/songs-move/`, not a git repository):**
- Create:
  - `README.md` (the runbook, in English, with every command);
  - `export.sql`;
  - `move.mjs`, `lib/plan.mjs` and `lib/write.mjs`;
  - `package.json` (`"type": "module"`, dependency `pg` at its latest version);
  - `test/move.test.mjs`.

**Interfaces:**
- **`export.sql`:** run with `psql -At -f export.sql > songs-export.json` in church-app's database container. It
  prints one JSON document:
  - `{ "format": "church-app-songs/1", "exportedAt", "categories": [{ "id", "name" }], "newSongDays": number | null, "songs": [...] }`;
  - each song is `{ "id", "title", "number", "originalKey", "tempo", "timeSignature", "chordproSource", "categoryId", "notes", "author", "copyright", "createdAt", "updatedAt" }`;
  - the songs are only those with `deleted = false`, ordered by id;
  - timestamps are ISO 8601 strings in UTC.
- **`node move.mjs <file> --tenant <slug> [--dry-run]`** reads `DATABASE_URL` from the environment (it is already set
  in the hub backend container).
  - **The checks** run first, and each one stops the run with a Romanian message and exit code 1:
    - the file format is wrong;
    - the tenant is missing;
    - the tenant already has any song, deleted or not;
    - a field is over the hub's limits (`title` 1–255, `number` 50, `originalKey` 10, `tempo` 50, `timeSignature` 10,
      `author` 255, `copyright` 255; `chordproSource` non-empty).
  - **The plan:** each category maps to an existing tenant category when `lower(trim(name))` matches, or is created
    otherwise.
  - **Dry run:** it prints the counts (songs, categories reused, categories created, songs with no category) and
    writes nothing.
  - **A real run** does everything in one transaction:
    - it creates the missing categories;
    - it inserts each song as private, with `created_by` and `updated_by` null and `created_at`/`updated_at` from the
      file;
    - it adds one `song_history` row `imported` with `user_id` null;
    - it sets `tenant_settings.new_song_days` from `newSongDays`, only when the hub row has none;
    - it writes `id-map.json` (`{ "<old id>": <new id> }`) next to the input file;
    - it prints the same counts.
- **The printed messages,** exactly:
  - `Fișierul nu are formatul așteptat.`
  - `Biserica „<slug>” nu există în bibliotecă.`
  - `Biserica are deja cântări în bibliotecă. Mutarea se face o singură dată.`
  - `Cântarea <id> are un câmp prea lung: <field>.`
  - `Simulare: <n> cântări, <r> categorii existente, <c> categorii noi, <u> cântări fără categorie. Nu s-a scris nimic.`
  - `Gata: <n> cântări mutate, <c> categorii noi.`

- [ ] **Step 1: Write the failing tests** in `test/move.test.mjs`, using `node:test` and a throwaway PostgreSQL
  (`initdb` and `pg_ctl` from the local PostgreSQL 14 binaries):
  - **the hub schema:** run every file in `~/apps/songs-hub/backend/migrations/` in order;
  - **the export:** create a church-app-shaped `songs`/`song_categories` pair in a second throwaway database, with
    the columns of church-app migrations 028–031, then run `export.sql` against it;
  - **the move:**
    - a deleted song is left out;
    - a dry run writes nothing;
    - a real run moves the songs, keeps their dates, and maps `closing ` / `Închinare` to the existing categories
      without duplicates;
    - a second run is refused with the "already has songs" message and nothing changes;
    - a too-long title is refused before any write;
    - a failure inside the transaction (force one with a bad category id) leaves no row behind.
  - **Invented data only.**
- [ ] **Step 2: Run them to see them fail:** `cd ~/apps/songs-move && npm test`
- [ ] **Step 3: Implement `export.sql`, `lib/plan.mjs` (pure checks and mapping), `lib/write.mjs` (the transaction)
  and `move.mjs` (arguments and messages).** Then write `README.md`, which covers:
  - **before:** the full Coolify backups of both databases;
  - **step 1:** the export command, and copying the file out of the church-app database container;
  - **step 2:** copying `move.mjs`, `lib/` and the file into the hub backend container (`docker cp`), so that `pg`
    resolves from `/app/node_modules`;
  - **the run:** `--dry-run` first, then the real run;
  - **checks in the hub:** the song count, a few songs opened and their categories;
  - **going back:** the hub has no songs before the move, so deleting that tenant's songs and the categories created
    by the move undoes it. The README gives the SQL, scoped to the tenant id.
- [ ] **Step 4: Run the tests:** `cd ~/apps/songs-move && npm test`. All pass.
- [ ] **Step 5: No commit.** It is not a repository. Report the folder listing.

### Task 3 (church-app backend): remove the songs code, migration 090, the hub link

**Files (in `~/apps/church-app`, branch `feat/songs-hub-only`):**
- Create:
  - `backend/migrations/090_drop_old_songs.sql`;
  - `GET /api/v1/songs-hub/link` in `backend/src/routes/songsHub.routes.ts`, or a small router beside it.
- Delete (and remove their imports and mounts in `backend/src/index.ts`):
  - `controllers/SongController.ts`, `controllers/SongAIChatController.ts`, `controllers/ServicePlaylistController.ts`;
  - `routes/song.routes.ts`, `routes/servicePlaylist.routes.ts`;
  - `services/SongService.ts`, `services/SongExportImportService.ts`, `services/ServicePlaylistService.ts`;
  - `repositories/SongRepository.ts`, `repositories/ServicePlaylistRepository.ts`;
  - `utils/chordProParser.ts`, `utils/chordProExport.ts`, `utils/chordTranspose.ts`, `utils/chordNumbering.ts`,
    `utils/openSongConverter.ts`, `utils/songAITools.ts`, `utils/songPdfExport.ts`;
  - `templates/song-pdf.html`;
  - their tests;
  - `backend/seeds/modules/songs.ts`.
- Modify:
  - `modules/modules.ts`: the `songs` module keeps only `/singing-groups` and the hub link;
  - `services/settingsKeys.ts` and `services/SettingsService.ts`: drop `new_record_days_songs`;
  - `audit/history.ts`, `controllers/HistoryController.ts`, `services/HistoryService.ts`,
    `repositories/AuditLogRepository.ts`: drop the song entities;
  - `backend/seeds/coverage.ts`: drop the dropped tables;
  - `oidc/mountOidc.ts`, `routes/songsHub.routes.ts`: drop `SONGS_HUB`;
  - `backend/package.json`: remove the dependencies only the removed code used, after checking with grep (for example
    the PDF browser package, if the schedules code does not use it).

**Interfaces:**
- **Produces `GET /api/v1/songs-hub/link`:**
  - it is authenticated, needs `view_songs`, and answers 404 when the `songs` module is off;
  - connected: `{ success: true, data: { connected: true, url: '<hubUrl>/login?client=<url-encoded client_id>' } }`;
  - not connected: `{ success: true, data: { connected: false, canConnect: <the user is an administrator> } }`;
  - it never returns the client secret.

- [ ] **Step 1: Write the failing tests:**
  - **the link route:**
    - connected → the url with the encoded client id;
    - not connected → `connected: false`, with `canConnect` true for an administrator and false for a `view_songs`
      member;
    - no `view_songs` → 403;
    - the module off → 404;
  - **migration 090,** on a database migrated to 089 with seeded songs, playlists and audit rows:
    - the four tables are gone;
    - the song and song_category audit rows are gone, and the other audit rows stay;
    - singing groups and their schedules are untouched;
    - running it twice is fine;
  - **the old routes:** `/api/v1/songs` and `/api/v1/service-playlists` answer 404;
  - **the hub settings and the provider** work with `SONGS_HUB` unset.
- [ ] **Step 2: Run them to see them fail** (the repo's backend test command, for example
  `cd backend && REQUIRE_PG=1 npm test -- <files>`).
- [ ] **Step 3: Delete, modify and implement as listed.**
  - Grep the whole backend for every removed name (`SongService`, `chordPro`, `servicePlaylist`, `song-pdf`,
    `new_record_days_songs`, `SONGS_HUB`) until nothing outside the migrations refers to them.
  - Check the AI chat module names stored for songs by reading `SongAIChatController.ts` before you delete it.
- [ ] **Step 4: Run all of these.** All pass, and the seed coverage test passes.
  - `cd backend && REQUIRE_PG=1 npm test`;
  - `npx tsc --noEmit`;
  - `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`;
  - `node scripts/release/scan-terms.mjs .`.
- [ ] **Step 5: Commit** `feat(songs)!: remove the old songs module; songs live in the songs hub`

### Task 4 (church-app frontend): remove the songs pages, the new "Cântări" menu, docs

**Files:**
- Delete:
  - `frontend/src/app/dashboard/songs/**` and `frontend/src/app/dashboard/service-playlist/**`;
  - `frontend/src/components/songs/**`;
  - `frontend/src/lib/api/songs.ts`, `frontend/src/lib/api/servicePlaylists.ts`, `frontend/src/lib/monaco/chordpro-language.ts`;
  - `frontend/src/utils/chordNumbering.ts`, `frontend/src/utils/chordTranspose.ts`;
  - the three `songs*AIChatConfig.ts` files and their tests.
- Modify:
  - `frontend/src/components/sidebar/menuConfig.ts` and the sidebar that renders it;
  - `frontend/src/lib/modules.ts` (the `songs` description and paths);
  - `frontend/src/app/dashboard/settings/page.tsx` (drop the songs "new" days field);
  - `frontend/src/hooks/useNewRecordCheck.ts`, if it names songs;
  - `frontend/src/components/ai-chat/AIChatPanel.tsx`, only to remove song-only branches;
  - `frontend/package.json` (remove packages only the removed code used, for example the Monaco editor, after
    checking with grep);
  - `CHANGELOG.md` (one line under `## [Unreleased]`);
  - `docs/LOCAL_DEV.md` and `docs/guide/ai/environment.md` (drop `SONGS_HUB`; describe the hub link);
  - any doc under `docs/` that describes the old songs pages.

**Interfaces:**
- **Consumes:** `GET /api/v1/songs-hub/link` from Task 3.
- **Produces the sidebar item `Cântări` (icon `Music`, permission `view_songs`, module `songs`):**
  - **connected:** a plain link, in the same tab, to `data.url`;
  - **not connected, `canConnect`:** a link to `/dashboard/settings/songs-hub`;
  - **not connected otherwise:** the item is not shown.

  `Trupe Cântări` and `Programări Cântări` are unchanged.
- **`CHANGELOG.md`, the line under `## [Unreleased]`:**
  `- Songs now live in the songs hub: the old songs pages, playlists and songs AI chat are removed, and "Cântări" opens the hub (move the songs first; see the songs hub docs).`

- [ ] **Step 1: Write the failing tests** for the pure function that turns the link answer into the sidebar item
  (`frontend/src/lib/songsHubMenu.ts`), covering the three cases and a failed request (item hidden).
- [ ] **Step 2: Run them to see them fail:** `cd frontend && npm test`
- [ ] **Step 3: Delete, modify and implement as listed.** Grep the frontend for every removed import until
  `tsc` and `next build` pass.
- [ ] **Step 4: Run all of these.** All pass.
  - `cd frontend && npm test && npx tsc --noEmit && npx next build`;
  - the backend suite again;
  - `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`;
  - `node scripts/release/scan-terms.mjs .`.
- [ ] **Step 5: Commit** `feat(frontend)!: "Cântări" opens the songs hub; old songs pages removed`
