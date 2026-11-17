# Account Claim Approval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An account activated from `/claim-account` stays pending (cannot log in) until someone with
`approve_account_claims` approves it from `/dashboard/account-claims`.

**Architecture:** The claim still creates the `users` row, but with `is_active = false` and
`approval_status = 'pending'`, no roles, no welcome email. A new Repository → Service → Controller → routes
stack lists, approves and rejects pending claims; approval does what the claim used to finish (roles, member
email, welcome email). Login shows a pending-specific message; the access page cannot reactivate a pending
account.

**Tech Stack:** Express/TypeScript, `pg` raw SQL, vitest; Next.js App Router, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-16-account-claim-approval-design.md`

## Global Constraints

- Code, identifiers, comments, tests in English; only user-facing text in Romanian, exactly as written here.
- No real church/people names: tests use invented names (`Ana Florescu`, `exemplu.ro`).
- Files under ~300-400 lines: new logic goes in new files, not into `AuthService.ts` (581 lines) or
  `AccountClaimService.ts`.
- Push texts carry no names.
- Branch `feat/account-claim-approval` cut from `dev`; PR into `dev`; CHANGELOG line under `## [Unreleased]`.
- Before commit: `node scripts/release/scan-terms.mjs .` → 0 matches.

Exact Romanian copy:
- Claim done: «Cererea de activare a fost trimisă. Vei putea intra în cont după ce secretarul bisericii o aprobă.»
- Second claim while pending: «Există deja o cerere de activare pentru acest cont. Așteaptă aprobarea secretarului bisericii.»
- Login pending: «Contul tău așteaptă aprobarea secretarului bisericii.»
- Reactivate pending: «Contul așteaptă aprobarea. Aprobă-l din «Cereri de activare».»
- Approve/reject on non-pending: «Cererea nu mai este în așteptare.»
- Push: title «Cerere nouă de activare cont», body «A sosit o cerere nouă de activare a contului. Apăsați pentru a o vedea.»
- Menu label «Cereri Activare»; page title «Cereri de activare»; buttons «Aprobă» / «Respinge»; reject confirm
  «Respingi cererea? Contul în așteptare va fi șters.»; empty list «Nu există cereri de activare în așteptare.»

## Review Focus

- A pending account whose owner resets the password still cannot log in (reset ends sessions, issues none).
- Approve and reject racing each other, or two approvers clicking at once: exactly one wins, the other gets
  «Cererea nu mai este în așteptare.» (conditional `UPDATE … WHERE approval_status = 'pending'`).
- Reject frees the member and the login: the same person can claim again afterwards.
- Existing accounts (pre-migration) and dashboard-created accounts are `approved` and unaffected.
- A pending user never receives push / notifications (they are `is_active = false`, existing joins already filter).

---

### Task 1: Migration, permission, zone

**Files:**
- Create: `backend/migrations/087_account_claim_approval.sql`
- Modify: `backend/src/access/zones.ts` (secretariat group, after `registrations`)
- Modify: `backend/src/types/index.ts:12` (`User`)
- Test: `backend/src/access/__tests__/zones.test.ts` (already fails when a permission has no zone)

**Interfaces:**
- Produces: columns `users.approval_status VARCHAR(10) NOT NULL DEFAULT 'approved' CHECK (IN ('pending','approved'))`,
  `users.claim_channel VARCHAR(10) NULL CHECK (IN ('email','phone'))`, `users.claim_contact VARCHAR(254) NULL`,
  `users.claim_requested_at TIMESTAMPTZ NULL`; partial index on `users(claim_requested_at) WHERE approval_status = 'pending'`.
  Permission `approve_account_claims` (resource `account_claims`, action `approve`), granted to `admin`,
  `secretary`, `pastor` with `ON CONFLICT DO NOTHING` (pattern: `038_add_baptism_requests_permissions.sql`).
  `User.approval_status: 'pending' | 'approved'`.

- [ ] Step 1: Write the migration; add zone `{ key: 'account_claims', group: 'secretariat', label: 'Cereri de activare cont', levels: { full: ['approve_account_claims'] } }`; add the `User` field.
- [ ] Step 2: Run `cd backend && REQUIRE_PG=1 npx vitest run src/access/__tests__/zones.test.ts` → PASS (and the migration applies in the throwaway Postgres).
- [ ] Step 3: Commit `feat(claims): pending approval columns and permission`.

### Task 2: Claim creates a pending account

**Files:**
- Modify: `backend/src/services/AccountClaimService.ts`
- Modify: `backend/src/services/pushNotifications.ts`
- Test: `backend/src/services/__tests__/AccountClaimService.test.ts`, `backend/src/services/__tests__/pushNotifications.test.ts` (create if missing)

**Interfaces:**
- Produces: `pushNotifications.accountClaimRequested(): void` — `coolingDown('account-claim')`,
  `sendToPermission('approve_account_claims', { title, body, url: '/dashboard/account-claims', tag: 'account-claims' })`.
- `createAccountFromVerifiedContact` return type becomes `{ email: string; pending: true }`.

- [ ] Step 1: Failing tests in `AccountClaimService.test.ts`:
  - `creates the account inactive and pending, with the claim contact` — INSERT params include `is_active=false`,
    `approval_status='pending'`, the verification `channel` and `contact`.
  - `does not assign roles, write the member email or send the welcome email on claim` — `assignClaimRoles` not
    called, no `UPDATE members SET email`, `sendAccountWelcomeEmail` not called.
  - `notifies approvers of a new claim` — `pushNotifications.accountClaimRequested` called once after COMMIT.
  - `refuses a second claim while the first is pending` — the accounts query returns the member with
    `approval_status='pending'` → ValidationError with the «Există deja o cerere…» text.
- [ ] Step 2: Run `cd backend && npx vitest run src/services/__tests__/AccountClaimService.test.ts` → FAIL.
- [ ] Step 3: Implement. The accounts query in `getEligibleMember` reads `member_id, approval_status`; when the
  claimant's own account is pending, throw the pending message instead of `alreadyActivatedMessage`. The chosen
  email (`newEmail`) is stored only as the user's login; moving it into the member file moves to Task 3.
- [ ] Step 4: Run tests → PASS. Commit `feat(claims): activation creates a pending account`.

### Task 3: Review repository, service, routes

**Files:**
- Create: `backend/src/repositories/AccountClaimReviewRepository.ts`
- Create: `backend/src/services/AccountClaimReviewService.ts`
- Create: `backend/src/controllers/AccountClaimReviewController.ts`
- Create: `backend/src/routes/accountClaimReview.routes.ts`
- Modify: `backend/src/index.ts` — `app.use(\`${config.server.apiPrefix}/account-claims\`, accountClaimReviewRoutes)`
- Test: `backend/src/services/__tests__/AccountClaimReviewService.test.ts`, `backend/src/routes/__tests__/accountClaimReview.routes.test.ts`

**Interfaces:**
- Consumes: Task 1 columns; `assignClaimRoles(client, userId, churchPosition)` from `access/autoRoles`;
  `setAuditActor`; `EmailService.sendAccountWelcomeEmail(email, name)`; `isPlaceholderEmail`.
- Produces:
  - `type PendingClaim = { userId: number; memberId: number; memberName: string; channel: 'email' | 'phone'; contact: string; login: string; memberEmail: string | null; memberPhone: string | null; requestedAt: string }`
  - `AccountClaimReviewService.listPending(): Promise<PendingClaim[]>` (oldest first)
  - `AccountClaimReviewService.approve(actorId: number, userId: number): Promise<void>`
  - `AccountClaimReviewService.reject(actorId: number, userId: number): Promise<void>`
  - Routes (all `authenticate, authorize('approve_account_claims')`): `GET /`, `POST /:userId/approve`,
    `POST /:userId/reject`; `userId` validated `isInt({ min: 1 })`. Response `{ success: true, data? }`.

- [ ] Step 1: Failing service tests:
  - `approve activates the account, assigns roles and records the approver` — conditional
    `UPDATE users SET is_active = true, approval_status = 'approved' … WHERE id = $1 AND approval_status = 'pending' RETURNING …`;
    `assignClaimRoles` called with the member's `church_position`; `setAuditActor` with the actor.
  - `approve writes the chosen email into a member file without a real email` — same rule as today: only when
    the member email is empty or a placeholder and the login is not a placeholder.
  - `approve sends the welcome email only for a real email login`.
  - `approve and reject refuse a request that is no longer pending` — UPDATE/DELETE affects 0 rows →
    ValidationError «Cererea nu mai este în așteptare.»
  - `reject deletes only a pending account` — `DELETE FROM users WHERE id = $1 AND approval_status = 'pending'`.
- [ ] Step 2: Failing route tests: 401 without token, 403 without `approve_account_claims`, 400 on `userId=abc`,
  200 for each route with the permission (service mocked, pattern: `accountClaim.routes.test.ts`).
- [ ] Step 3: Run both → FAIL. Implement. `listPending` joins `members` for name, `email`, `phone_number`.
- [ ] Step 4: Run → PASS. Commit `feat(claims): approve or reject pending activations`.

### Task 4: Login message and access-page guard

**Files:**
- Modify: `backend/src/services/AuthService.ts:219` (login), `backend/src/services/AccessUserService.ts:126` (reactivate)
- Modify: the access user read model so `requireUser` exposes `approvalStatus` (`AccessUserRepository`)
- Test: `backend/src/services/__tests__/AuthService.login.test.ts`, `AuthService.resetToken.test.ts`, the existing `AccessUserService` test file

**Interfaces:**
- Consumes: `User.approval_status` (Task 1).

- [ ] Step 1: Failing tests:
  - `tells a pending account with the right password that it awaits approval` → UnauthorizedError «Contul tău așteaptă aprobarea secretarului bisericii.»
  - `gives a pending account with a wrong password the generic wrong-login message` (state stays hidden).
  - `a password reset leaves a pending account unable to log in` — reset succeeds; a later login still gets the pending message.
  - `reactivate refuses a pending account` → ValidationError «Contul așteaptă aprobarea. Aprobă-l din «Cereri de activare».»
- [ ] Step 2: Run → FAIL. Implement: in `login`, check `approval_status === 'pending'` before the `is_active` check.
- [ ] Step 3: Run → PASS. Commit `feat(claims): pending accounts cannot log in or be reactivated`.

### Task 5: Frontend — claim result and approval page

**Files:**
- Modify: `frontend/src/app/claim-account/page.tsx` (success state text; no auto-login/redirect to login form as "ready")
- Create: `frontend/src/lib/accountClaimReviewApi.ts` (pattern: `registrationApi`)
- Create: `frontend/src/app/dashboard/account-claims/page.tsx`
- Modify: `frontend/src/components/sidebar/menuConfig.ts:85` — `{ href: '/dashboard/account-claims', label: 'Cereri Activare', icon: UserCheck, permission: 'approve_account_claims' }`
- Test: `frontend/src/app/dashboard/account-claims/__tests__/page.test.tsx`, claim page test if one exists

**Interfaces:**
- Consumes: Task 3 routes and `PendingClaim`.
- Produces: `accountClaimReviewApi.listPending()`, `.approve(userId)`, `.reject(userId)`.

- [ ] Step 1: Failing tests: page lists name (link to `/dashboard/members/{memberId}`), contact used with its
  channel, the member file's email and phone, request date; empty state text; reject asks for confirmation and
  removes the row; approve removes the row; an error message from the API is shown.
- [ ] Step 2: Run `cd frontend && npm test` → FAIL. Implement; big readable text, one card per request on mobile.
- [ ] Step 3: Claim page: after success show the «Cererea de activare a fost trimisă…» text instead of the
  "account ready" message.
- [ ] Step 4: Run tests → PASS. Commit `feat(claims): activation requests page`.

### Task 6: Seed, changelog, full verification

**Files:**
- Modify: `backend/seeds/modules/accounts.ts` — one pending claim for an unused active member (invented data), login `{digits}@` placeholder via the existing placeholder helper, `claim_channel='phone'`.
- Modify: `CHANGELOG.md` under `## [Unreleased]`: «Account activations now wait for approval by the secretary, pastor or an admin (new page "Cereri de activare").»

- [ ] Step 1: Seed change; run the seed locally (ports 5433/3010) and open `/dashboard/account-claims` as `secretar`: one request shown; approve it; log in with it.
- [ ] Step 2: Run all: `cd backend && REQUIRE_PG=1 npm test`, `cd frontend && npm test`, `npx tsc --noEmit` in both, `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`, `node scripts/release/scan-terms.mjs .` → all green, 0 matches.
- [ ] Step 3: `/security-review` on the branch; fix confirmed findings.
- [ ] Step 4: Commit `chore(claims): seed and changelog`. Ask the user before pushing / opening the PR.
