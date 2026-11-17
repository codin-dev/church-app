# church-app as OIDC provider (songs hub, phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every church-app install can act as an OpenID Connect provider for one connected songs hub, so its people
log in to the hub with their church-app account and the hub learns only their id, name and songs permissions.

**Architecture:** `oidc-provider` (panva) mounted under `/api/v1/oidc`, before the JSON and form body parsers,
created lazily per issuer, storing its state in PostgreSQL through an adapter. Its login step hands the browser to a
church-app page that confirms the interaction with the person's normal bearer token. An administrator connects the
install to a hub by pasting an enrollment code; church-app then registers the hub as its only client.

**Tech Stack:** Express 5 / TypeScript (CommonJS), `pg` raw SQL, `oidc-provider` 9.x, `openid-client` 6.x (tests
only), Vitest with `ThrowawayPostgres`, Next.js App Router, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-16-songs-hub-design.md` (sections "Identity and login", "Connecting a
church", "Security checklist"; enrollment contract in "Enrollment contract").

## Global Constraints

- Work on `feat/oidc-provider`, cut from the current `origin/dev`; PR into `dev`, squash merge.
- Code, identifiers, comments, test titles and docs in English; user-facing text in Romanian, exactly as written here.
- No church name, domain or person in any file; examples use `cantari.exemplu.ro` and `biserica.exemplu.ro`.
  `node scripts/release/scan-terms.mjs .` reports 0 matches before every commit.
- Next migration number is `088` (two `087_…` files exist on `dev`); check again before creating it.
- Every new table goes into `INTENTIONALLY_EMPTY` in `backend/seeds/coverage.ts` with its reason.
- Files stay under ~300–400 lines; everything new lives in `backend/src/oidc/`.
- The feature is invisible until enabled: the settings entry shows only when the backend env `SONGS_HUB=on`;
  every `/api/v1/oidc/*` route answers 404 while no active client exists.
- Claims are exactly `sub`, `name`, `songs`. No email, phone or member data.
- Token lifetimes: access token and ID token 300 s, refresh token 30 days (rotating), interaction 600 s.
- PKCE `S256` required, response type `code` only, exact redirect URIs, no consent screen (the hub is first-party).
- Secrets at rest use the existing `encryptEmailPassword` / `decryptEmailPassword`, as `vapidKeys.ts` does.
- Before the PR: all four test commands from `AGENTS.md`, `/security-review`, one CHANGELOG line under `## [Unreleased]`.

## Review Focus

1. **The domain changes after install** (setup wizard sets `public_domain`): the issuer changes, so the provider must
   be rebuilt for the new issuer and tokens of the old one stop working. Test in Task 6.
2. **The church-app access token in `localStorage` has expired** when the continue page loads: the person must land
   on the login page and come back to the same interaction, not see an error. Test in Task 9.
3. **The interaction expired** (tab left open over 10 minutes) or **was already confirmed** (double click, two tabs):
   the confirm endpoint answers 410 with a Romanian message, never 500. Tests in Task 7 and Task 8.
4. **A person without any songs permission** logs in: login succeeds with `songs: []`; the hub decides what they see.
   Test in Task 5.
5. **A malicious or mistyped enrollment code** (http URL, private address, hub answers slowly, refuses or redirects):
   connecting fails with a clear message and stores nothing. Tests in Task 10.

---

### Task 1: Dependency and loading check

`oidc-provider` 9 is ESM-only; the backend is CommonJS (ts-node in dev, `tsc` in production, Vitest in tests).

**Files:**
- Modify: `backend/package.json` (dependency `oidc-provider`, devDependency `openid-client`, exact versions)
- Create: `backend/src/oidc/loadProvider.ts`
- Test: `backend/src/oidc/__tests__/loadProvider.test.ts`

**Interfaces:**
- Produces: `loadProviderClass(): Promise<typeof import('oidc-provider').default>`

- [ ] **Step 1:** `cd backend && npm install --save-exact oidc-provider@9 && npm install --save-exact -D openid-client@6`.
- [ ] **Step 2: Write the failing test** `loads the oidc-provider class`: `expect(typeof await loadProviderClass()).toBe('function')`.
- [ ] **Step 3:** Run `npx vitest run src/oidc/__tests__/loadProvider.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement `loadProviderClass`** with a dynamic `import('oidc-provider')` cached in a module variable.
  If `tsc` (CommonJS output) rewrites `import()` into `require()`, use
  `new Function('s', 'return import(s)')` so the compiled file keeps a real dynamic import.
- [ ] **Step 5:** Run the test (PASS), then `npm run build && node -e "require('./dist/src/oidc/loadProvider').loadProviderClass().then(c => console.log(typeof c))"`. Expected: `function`.
- [ ] **Step 6: Commit** `chore(oidc): add oidc-provider and a CommonJS-safe loader`.

### Task 2: Migration and seed coverage

**Files:**
- Create: `backend/migrations/088_oidc_provider.sql`
- Modify: `backend/seeds/coverage.ts` (`INTENTIONALLY_EMPTY`)
- Test: `backend/src/oidc/__tests__/oidcMigration.test.ts`

**Interfaces:**
- Produces the tables:
  - `oidc_payloads (id TEXT, model TEXT, payload JSONB NOT NULL, account_id TEXT, grant_id TEXT, uid TEXT,
    expires_at TIMESTAMPTZ, consumed_at TIMESTAMPTZ, PRIMARY KEY (model, id))`, indexes on `grant_id`, `uid`,
    `account_id`, `expires_at`.
  - `oidc_clients (client_id TEXT PRIMARY KEY, client_secret_enc TEXT NOT NULL, redirect_uris TEXT[] NOT NULL,
    post_logout_redirect_uris TEXT[] NOT NULL DEFAULT '{}', hub_url TEXT NOT NULL, hub_name TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    disabled_at TIMESTAMPTZ)`, plus a partial unique index allowing one row with `disabled_at IS NULL`.

- [ ] **Step 1: Write the failing test** (pattern of `servantTypesMigration.test.ts`, `pg.start('088')`):
  `creates both tables`, and `allows only one active client` (second active insert throws a unique violation;
  inserting after setting `disabled_at` on the first succeeds).
- [ ] **Step 2:** Run with `REQUIRE_PG=1`. Expected: FAIL, relation does not exist.
- [ ] **Step 3:** Write the migration. Add both tables to `INTENTIONALLY_EMPTY`: `oidc_payloads` — "short-lived
  login state, created only by real logins"; `oidc_clients` — "filled only when an administrator connects a songs hub".
- [ ] **Step 4:** Run the test and `cd backend && npm test -- seeds` (coverage test). Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): tables for provider state and the connected hub`.

### Task 3: PostgreSQL adapter

**Files:**
- Create: `backend/src/oidc/PgAdapter.ts`, `backend/src/oidc/OidcClientRepository.ts`
- Test: `backend/src/oidc/__tests__/PgAdapter.test.ts`

**Interfaces:**
- Produces: `class PgAdapter` implementing the `oidc-provider` adapter interface (`upsert`, `find`, `findByUid`,
  `findByUserCode`, `consume`, `destroy`, `revokeByGrantId`), constructed with the model name.
  For model `Client`, `find(id)` reads the active row of `oidc_clients` and returns
  `{ client_id, client_secret, redirect_uris, post_logout_redirect_uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'client_secret_basic' }`;
  `upsert` for `Client` throws (clients are written only by enrollment).
- Produces: `OidcClientRepository` with `findActive(): Promise<OidcClientRow | null>`,
  `insert(row: NewOidcClient): Promise<void>`, `disableActive(): Promise<string | null>` (returns the disabled
  `client_id`), `hasActive(): Promise<boolean>`.
- Produces: `revokeOidcForAccount(userId: number): Promise<void>` (deletes every payload with that `account_id`),
  `revokeOidcForClient(clientId: string): Promise<void>` (deletes every payload whose `payload->>'clientId'` is that
  client) and `purgeExpiredOidcPayloads(): Promise<number>`.

- [ ] **Step 1: Write the failing tests:** `stores and finds a payload by id, uid and grant`;
  `find ignores expired rows`; `consume sets consumed_at and find returns consumed: true`;
  `revokeByGrantId deletes every model of that grant`; `revokeOidcForAccount deletes only that account`;
  `Client find returns the active client with the decrypted secret`; `Client find returns undefined when disabled`.
- [ ] **Step 2:** Run with `REQUIRE_PG=1`. Expected: FAIL.
- [ ] **Step 3:** Implement. `upsert(id, payload, expiresIn)` writes `account_id = payload.accountId`,
  `grant_id = payload.grantId`, `uid = payload.uid`, `expires_at = now() + expiresIn seconds`
  (`ON CONFLICT (model, id) DO UPDATE`).
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): PostgreSQL adapter for provider state`.

### Task 4: Signing and cookie keys

**Files:**
- Create: `backend/src/oidc/oidcKeys.ts`
- Test: `backend/src/oidc/__tests__/oidcKeys.test.ts`

**Interfaces:**
- Produces: `loadOidcKeys(): Promise<{ jwks: { keys: JsonWebKey[] }; cookieKeys: string[] }>`.
  Stored in `app_keys` as `oidc_signing_jwk` (private EC P-256 JWK as JSON, encrypted, with `kid`, `alg: 'ES256'`,
  `use: 'sig'`) and `oidc_cookie_key` (32 random bytes base64url, encrypted), via `AppKeysRepository.insertIfMissing`.

- [ ] **Step 1: Write the failing tests:** `generates and stores keys once` (two calls return the same `kid` and cookie
  key, `app_keys` holds two rows); `stores the private key encrypted` (the raw `app_keys.value` does not contain `"d":`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with `crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })` and
  `privateKey.export({ format: 'jwk' })`; `kid` = 16 random bytes base64url.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): signing and cookie keys made by the backend`.

### Task 5: Accounts and claims

**Files:**
- Create: `backend/src/oidc/accounts.ts`
- Test: `backend/src/oidc/__tests__/accounts.test.ts`

**Interfaces:**
- Consumes: `UserRepository.getAccessState(userId)`, `UserRepository.getUserRolesAndPermissions(userId)`, the songs
  zone levels in `backend/src/access/zones.ts`.
- Produces: `SONGS_PERMISSIONS = ['view_songs', 'manage_songs', 'manage_song_categories'] as const` (read from the
  zone definition, not retyped), and
  `findOidcAccount(sub: string, issuedAtSeconds?: number): Promise<{ accountId: string; claims(): Promise<{ sub: string; name: string; songs: string[] }> } | undefined>`.

- [ ] **Step 1: Write the failing tests** (stubbed repository):
  - `returns undefined for a missing or deactivated user`;
  - `returns undefined when sessions were revoked after the token was issued` (`sessionsRevokedAt` 10 s after `issuedAtSeconds`);
  - `keeps only songs permissions in the songs claim` (input includes `manage_members`; output has only songs ones);
  - `logs in a user without songs permissions with songs: []`;
  - `uses the member's full name, else "Utilizator <id>"`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Name: member `first_name last_name` of the user (same join as `SongRepository` uses for
  `created_by`); fallback `Utilizator ${id}`. Never the email.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): account lookup with songs claims only`.

### Task 6: Provider and mounting

**Files:**
- Create: `backend/src/oidc/provider.ts`, `backend/src/oidc/mountOidc.ts`
- Modify: `backend/src/index.ts` (call `mountOidc(app)` right after `helmet()`/`cors()`, before `express.json()`,
  `express.urlencoded()` and `apiLimiter`; start a daily `purgeExpiredOidcPayloads`)
- Test: `backend/src/oidc/__tests__/provider.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4, 5; `publicUrlConfig()`.
- Produces: `oidcIssuer(): string` = `${publicUrlConfig().frontendUrl}/api/v1/oidc`;
  `getProvider(): Promise<Provider>` (cached per issuer, rebuilt when the issuer changes);
  `mountOidc(app: Express): void` — mounts the interaction router (Task 7) at `/api/v1/oidc/interaction`, then a
  handler at `/api/v1/oidc` that answers 404 `{ error: 'not_found' }` when `OidcClientRepository.hasActive()` is
  false, else delegates to `provider.callback()`. A dedicated rate limiter (30 requests/minute/IP) guards both.
- Provider configuration (values from Global Constraints): `features.devInteractions.enabled: false`,
  `features.revocation.enabled: true`; `pkce.required: () => true`; `responseTypes: ['code']`;
  `scopes: ['openid', 'profile', 'songs', 'offline_access']`;
  `claims: { openid: ['sub'], profile: ['name'], songs: ['songs'] }`;
  `ttl: { AccessToken: 300, IdToken: 300, RefreshToken: 2592000, Interaction: 600, Session: 2592000, Grant: 2592000 }`;
  `rotateRefreshToken: true`; `issueRefreshToken` when `offline_access` was granted;
  `interactions.url: (_, i) => '/api/v1/oidc/interaction/' + i.uid`; `loadExistingGrant` grants the requested
  scopes for the registered client without a consent prompt; `findAccount: (_, sub, token) => findOidcAccount(sub, token?.iat)`;
  `cookies.keys` from Task 4; `provider.proxy = true`.

- [ ] **Step 1: Write the failing tests:**
  - `answers 404 on discovery while no client is connected`;
  - `serves discovery with the issuer from the public URL once a client exists` (`issuer` = `https://biserica.exemplu.ro/api/v1/oidc`);
  - `rebuilds the provider when the saved domain changes` (call `setSavedDomain('alta.exemplu.ro')`; discovery shows the new issuer);
  - `still parses JSON on other routes` (an existing JSON route keeps working when mounted through `index.ts` order).
- [ ] **Step 2:** Run with `REQUIRE_PG=1`. Expected: FAIL.
- [ ] **Step 3:** Implement `provider.ts` and `mountOidc.ts`, then wire `index.ts`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): provider mounted under /api/v1/oidc, off until a hub is connected`.

### Task 7: Interaction endpoints

**Files:**
- Create: `backend/src/oidc/interaction.routes.ts`
- Test: covered end to end in Task 8; unit tests here for the error mapping.

**Interfaces:**
- Consumes: `getProvider()`, `authenticate` from `middleware/auth.ts`.
- Produces (router mounted at `/api/v1/oidc/interaction` by `mountOidc`, own `express.json()`):
  - `GET /:uid` → 303 to `${frontendUrl}/oidc/continue/${uid}`.
  - `POST /:uid/confirm` (`authenticate`) → `200 { redirectTo: string }`. Loads `provider.interactionDetails(req, res)`,
    requires `details.uid === req.params.uid`, finishes with
    `provider.interactionResult(req, res, { login: { accountId: String(req.user.id) } }, { mergeWithLastSubmission: false })`.
  - `POST /:uid/abort` → `200 { redirectTo }` with result `{ error: 'access_denied', error_description: 'Conectarea a fost anulată.' }`.
  - Any `SessionNotFound` or a missing or already finished interaction → `410 { error: 'Cererea de conectare a expirat. Deschide din nou biblioteca de cântări.' }`.

- [ ] **Step 1: Write the failing test** `maps a missing interaction to 410 with the Romanian message`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the router.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): confirm the login step with the church-app session`.

### Task 8: End-to-end login flow

**Files:**
- Test: `backend/src/oidc/__tests__/flow.test.ts`

**Interfaces:**
- Consumes: everything above; `openid-client` as the hub; an Express app built as `index.ts` does it
  (`helmet`, `cors`, `mountOidc`, then `express.json`, `express.urlencoded`), listening on a random port with
  `PUBLIC_URL=http://127.0.0.1:<port>`; an `oidc_clients` row inserted directly; an access token signed with
  `config.jwt.secret` for a seeded user with `view_songs`; a small cookie jar over `fetch` with `redirect: 'manual'`.

- [ ] **Step 1: Write the tests:**
  - `logs in and returns sub, name and songs` (ID token claims `{ sub: String(userId), name, songs: ['view_songs'] }`; no `email`);
  - `refreshes the tokens and rotates the refresh token`;
  - `refuses a refresh after the user is deactivated` (`invalid_grant`);
  - `refuses a refresh after revokeAllUserTokens` (Task 9 hook; mark `it.todo` until Task 9);
  - `refuses a request without PKCE`, `refuses an unregistered redirect_uri`, `refuses an unknown client`;
  - `answers 410 to a second confirm of the same interaction`;
  - `answers 401 to a confirm without a bearer token`.
- [ ] **Step 2:** Run with `REQUIRE_PG=1`. Expected: PASS (fix the earlier tasks on failure, not the test).
- [ ] **Step 3: Commit** `test(oidc): full authorization code flow against the provider`.

### Task 9: Revocation and the continue page

**Files:**
- Modify: `backend/src/services/AuthService.ts` (`revokeAllUserTokens` also calls `revokeOidcForAccount(userId)`)
- Modify: `backend/src/oidc/__tests__/flow.test.ts` (turn the `it.todo` into a test)
- Create: `frontend/src/lib/oidcContinue.ts`, `frontend/src/app/oidc/continue/[uid]/page.tsx`
- Test: `frontend/src/lib/oidcContinue.test.ts`

**Interfaces:**
- Produces: `continueOidc(uid: string, deps: { hasToken(): boolean; post(path: string): Promise<{ status: number; body: { redirectTo?: string; error?: string } }> }): Promise<{ kind: 'redirect'; url: string } | { kind: 'login'; url: string } | { kind: 'error'; message: string }>`.
  `post` is the existing API client, so an expired access token is refreshed the way every other call does it.

- [ ] **Step 1: Write the failing tests:**
  - backend: `refuses a refresh after revokeAllUserTokens`;
  - frontend: `sends a visitor without a token to login and back` (`url` = `/login?redirectUrl=%2Foidc%2Fcontinue%2Fabc`);
  - `sends a 401 to login the same way`; `redirects to redirectTo on 200`;
  - `shows the server message on 410`;
  - `shows "Conectarea la biblioteca de cântări nu a reușit. Încearcă din nou." on any other failure`.
- [ ] **Step 2:** Run `cd backend && REQUIRE_PG=1 npx vitest run src/oidc` and `cd frontend && npm test -- oidcContinue`. Expected: FAIL.
- [ ] **Step 3:** Implement the hook, `continueOidc` and the page. The page shows "Se deschide biblioteca de cântări…",
  calls `continueOidc` once, follows `redirect` with `window.location.assign`, `login` with `router.replace`, and on
  `error` shows the message and a button "Anulează" that posts `/oidc/interaction/<uid>/abort` and follows its
  `redirectTo`. Check that `safeRedirectPath` in `login/page.tsx` accepts `/oidc/continue/<uid>`; adjust it if not.
- [ ] **Step 4:** Run both. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): continue page and revocation with church-app sessions`.

### Task 10: Connecting a hub

**Files:**
- Create: `backend/src/oidc/enrollment.ts`, `backend/src/routes/songsHub.routes.ts` (mounted at `/api/v1/songs-hub` in `index.ts`)
- Test: `backend/src/oidc/__tests__/enrollment.test.ts`

**Interfaces:**
- Consumes: `OidcClientRepository`, `oidcIssuer()`, `revokeOidcForClient(clientId)` (Task 3).
- Produces:
  - `parseEnrollmentCode(code: string, opts?: { allowLocal?: boolean }): { hubOrigin: string; secret: string } | null`
    — accepts `https://<host>/e/<secret>` with `<secret>` matching `^[A-Za-z0-9_-]{16,128}$`; refuses http (unless
    `allowLocal`), credentials in the URL, IP literals in private, loopback or link-local ranges (unless `allowLocal`).
  - `connectHub(code: string, actorId: number, deps?): Promise<{ hubName: string; hubUrl: string }>` — generates
    `client_id` = `hub_` + 16 random bytes base64url and a 32-byte secret, inserts the client with redirect URIs
    `${hubOrigin}/auth/callback` and post-logout `${hubOrigin}/` (fixed by the contract in the spec), POSTs the
    enrollment request with a 10 s timeout and `redirect: 'error'`, stores `hub_name` from a 200, and deletes the
    client again on any failure.
  - Routes, all `authenticate` + `requireAdmin`, 404 unless `SONGS_HUB=on`:
    `GET /` → `{ connected: boolean, hubName?, hubUrl?, connectedAt? }`;
    `POST /connect { code }` → the status; `DELETE /` → disables the client and deletes its payloads.
  - Errors (Romanian, 400 unless noted): "Codul de conectare nu este valid.";
    "Biblioteca de cântări nu a putut fi contactată. Încearcă din nou." (502);
    "Biblioteca de cântări a refuzat codul. Cere un cod nou."; "Biserica este deja conectată la o bibliotecă de cântări." (409).

- [ ] **Step 1: Write the failing tests** (a fake hub on a local HTTP server, `allowLocal: true`):
  - `connects and stores the client with an encrypted secret`;
  - `refuses http, private addresses and a malformed path` (`parseEnrollmentCode` cases);
  - `registers only the redirect URIs derived from the code's origin`;
  - `fails with 502 when the hub times out or redirects, and stores nothing`;
  - `serves discovery to the hub during the enrollment call` (the fake hub fetches it before answering 200);
  - `maps a 4xx from the hub to the refused-code message`;
  - `refuses a second connection while one is active`;
  - `disconnect disables the client and logs its users out of the hub`;
  - `answers 404 when SONGS_HUB is not on` and `403 for a non-admin`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Log connect and disconnect with `Logger` (actor id, hub origin; never the secret).
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): administrators connect the church to a songs hub`.

### Task 11: Settings page

**Files:**
- Create: `frontend/src/lib/api/songsHub.ts`, `frontend/src/app/dashboard/settings/songs-hub/page.tsx`
- Modify: `frontend/src/app/dashboard/settings/page.tsx` (entry shown only when `GET /songs-hub` does not answer 404)
- Test: `frontend/src/app/dashboard/settings/songs-hub/page.test.tsx`

**Interfaces:**
- Consumes: Task 10 routes.
- Produces: `getSongsHubStatus()`, `connectSongsHub(code: string)`, `disconnectSongsHub()`.

- [ ] **Step 1: Write the failing tests:** `shows the code field when not connected`;
  `shows "Conectat la <hubName>" and the date when connected`; `asks for confirmation before disconnecting`
  ("Oamenii bisericii nu vor mai putea intra în biblioteca de cântări cu contul de aici. Continui?");
  `shows the server error under the field`.
- [ ] **Step 2:** Run `cd frontend && npm test -- songs-hub`. Expected: FAIL.
- [ ] **Step 3:** Implement. Title "Bibliotecă de cântări"; field label "Cod de conectare"; buttons "Conectează" and
  "Deconectează"; help text "Codul îl primești de la administratorul bibliotecii de cântări." Big, plain layout like
  the other settings pages.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(oidc): settings page for the songs hub connection`.

### Task 12: Docs, changelog and checks

**Files:**
- Modify: `API_DOCUMENTATION.md` (the `/oidc` and `/songs-hub` routes), `CHANGELOG.md`

- [ ] **Step 1:** Add under `## [Unreleased]`: "Groundwork for the central songs library: an install can log its people
  in to it. Hidden and off unless `SONGS_HUB=on` is set."
- [ ] **Step 2:** Run all checks: `cd backend && REQUIRE_PG=1 npm test`, `cd frontend && npm test`,
  `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`, `npx tsc --noEmit` in `backend/` and `frontend/`,
  `node scripts/release/scan-terms.mjs .`. Expected: all green, 0 matches.
- [ ] **Step 3:** Run `/security-review` on the branch; fix confirmed findings or note in the PR why one does not apply.
- [ ] **Step 4: Commit** `docs(oidc): API reference and changelog`.
