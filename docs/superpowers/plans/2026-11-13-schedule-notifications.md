# Schedule Notifications and Preferences Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People in a published schedule are told (email / push / SMS, as they chose) about their own dates, at publish and when a change affects them; every account has channel preferences, asked once.

**Architecture:** Channel flags on `users`. One **reconcile** function per schedule: it computes who serves on which future date *now*, compares with what was already told (a log table), and sends each member only their added/removed dates; then updates the log. Publish, republish, every edit and deletion call the same function, so "notify only the affected" and "never send the same thing twice" come from one place. A sender turns per-member changes into email, push and SMS according to the flags; SMS for changes is held ~5 minutes per member and merged. Push respects `notify_push` centrally in `PushSubscriptionRepository`, so agenda, staff and bulk push follow it too.

**Tech Stack:** Express/TypeScript, `pg`, vitest (+ `ThrowawayPostgres`), nodemailer via `EmailService`, `web-push` via `PushService`, `smsService`; Next.js, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-13-my-schedules-and-notifications-design.md` (section "3.", "Decided by the church…", "Calls made after the builder check")

**Depends on:** both earlier plans (uses `isModuleOn`, `toSingingEntries`, `sortEntries`, `MyScheduleEntry`). Branch `feat/schedule-notifications` from `dev` after they are merged.

## Global Constraints

- Code in English; UI and message text in Romanian. Files under ~300–400 lines.
- Defaults: `notify_email = true`, `notify_push = true`, `notify_sms = false`.
- Only drafts → nothing; only future dates (from church-local today) are ever mentioned.
- A message contains only the recipient's own dates; never other people's names.
- Failed sends never fail the action (background, logged).
- Always sent regardless of flags: account emails (password reset/changed, claim, registration, welcome), the person's own request messages (certificate ready, baptism confirmation), verification codes.
- Preference endpoints and reconcile never take a member/user id from the request body for whom to act; preferences use `req.user.id` only.
- Migration `086_notification_preferences.sql`; the new log table goes in `INTENTIONALLY_EMPTY` (`backend/seeds/coverage.ts`) with reason "filled only by sent notifications".
- CHANGELOG line under `## [Unreleased]`; `scan-terms` 0 matches before each commit.

## Review Focus

- Two edits on the same schedule a second apart must not both send the same "added" date (concurrent reconcile). Pinned in Task 3 (per-schedule serialisation).
- A member moved from one date to another in the same edit gets one message with both the removal and the addition, not two. Pinned in Task 3.
- A member with two linked accounts gets one SMS, and one email per distinct address. Pinned in Task 4.
- A member without a phone number, or with SMS on but no SMS provider configured, gets email/push and no error. Pinned in Task 4.
- Bulk email from Comunicare skips a member whose account turned email off and reports it as skipped. Pinned in Task 6.

---

### Task 1: Migration, preference repository and endpoints

**Files:**
- Create: `backend/migrations/086_notification_preferences.sql`
- Create: `backend/src/repositories/NotificationPreferencesRepository.ts`
- Create: `backend/src/services/NotificationPreferencesService.ts`
- Modify: `backend/src/controllers/MemberProfileController.ts`, `backend/src/routes/memberProfile.routes.ts`
- Modify: `backend/seeds/coverage.ts`
- Test: `backend/src/services/__tests__/NotificationPreferencesService.test.ts`, `backend/src/repositories/__tests__/notificationPreferences.pg.test.ts`

**Interfaces:**
- Migration: `ALTER TABLE users ADD COLUMN notify_email BOOLEAN NOT NULL DEFAULT true, ADD COLUMN notify_push BOOLEAN NOT NULL DEFAULT true, ADD COLUMN notify_sms BOOLEAN NOT NULL DEFAULT false, ADD COLUMN notification_prompt_answered_at TIMESTAMPTZ NULL;` and

```sql
CREATE TABLE schedule_notification_log (
  schedule_kind VARCHAR(10) NOT NULL CHECK (schedule_kind IN ('preaching','singing')),
  schedule_id INTEGER NOT NULL,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  slot_date DATE NOT NULL,
  service_label VARCHAR(100) NOT NULL,
  role VARCHAR(150) NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (schedule_kind, schedule_id, member_id, slot_date, service_label, role)
);
```

- Produces:

```ts
type NotificationPreferences = { email: boolean; push: boolean; sms: boolean; promptAnswered: boolean; hasMember: boolean; hasPhone: boolean };
NotificationPreferencesService.get(userId): Promise<NotificationPreferences>;
NotificationPreferencesService.save(userId, { email, push, sms }: { email: boolean; push: boolean; sms: boolean }): Promise<NotificationPreferences>; // also sets notification_prompt_answered_at = NOW()
```

- Routes: `GET /profile/me/notifications`, `PUT /profile/me/notifications` (body validated: three booleans, required).

- [ ] **Step 1: Write the failing tests**: pg test (`pg.start('087')`, i.e. all migrations through 086) and checks a new user row gets `true, true, false, NULL`; service test: `save` stores the three flags and returns `promptAnswered: true`; PUT with a non-boolean returns 400 (route test in the style of `src/routes/__tests__/settings.routes.test.ts`).
- [ ] **Step 2: Run and see them fail**: `cd backend && REQUIRE_PG=1 npx vitest run src/services/__tests__/NotificationPreferencesService.test.ts src/repositories/__tests__/notificationPreferences.pg.test.ts` → FAIL.
- [ ] **Step 3: Implement** migration, repository (`hasPhone` = linked member has a non-empty `phone_number`), service, routes; add the log table to `INTENTIONALLY_EMPTY`.
- [ ] **Step 4: Run backend suite + `npx tsc --noEmit`** → PASS (the seed coverage test passes).
- [ ] **Step 5: Commit** `feat(notifications): channel preferences per account`

### Task 2: Push respects `notify_push` everywhere

**Files:**
- Modify: `backend/src/repositories/PushSubscriptionRepository.ts:69-79` (`findByUserIds` joins `u.notify_push = true`)
- Test: `backend/src/repositories/__tests__/pushSubscriptions.pg.test.ts`

- [ ] **Step 1: Failing test**: two users with subscriptions, one with `notify_push = false`; `findByUserIds([a, b])` returns only the other's.
- [ ] **Step 2: Run, see it fail.** `cd backend && REQUIRE_PG=1 npx vitest run src/repositories/__tests__/pushSubscriptions.pg.test.ts`
- [ ] **Step 3: Implement** the extra join condition (device subscriptions are kept).
- [ ] **Step 4: Run, see it pass.**
- [ ] **Step 5: Commit** `feat(notifications): push follows the account's push choice`

### Task 3: Reconcile (who must be told what)

**Files:**
- Create: `backend/src/services/scheduleReconcile.ts` (pure diff + per-schedule serialisation)
- Create: `backend/src/repositories/ScheduleNotificationRepository.ts`
- Test: `backend/src/services/__tests__/scheduleReconcile.test.ts`, `backend/src/repositories/__tests__/ScheduleNotificationRepository.pg.test.ts`

**Interfaces:**
- Consumes: `toSingingEntries`, `sortEntries`, `MyScheduleEntry`, `SingingCandidateRow` from `backend/src/services/mySchedules.ts`.
- Produces:

```ts
type ScheduleKind = 'preaching' | 'singing';
type MemberChange = { memberId: number; added: MyScheduleEntry[]; removed: MyScheduleEntry[] };

// pure
export function diffAssignments(current: Map<number, MyScheduleEntry[]>, told: Map<number, MyScheduleEntry[]>): MemberChange[]; // members with no change are left out

// repository
currentAssignments(kind: ScheduleKind, scheduleId: number, fromDate: string): Promise<Map<number, MyScheduleEntry[]>>; // empty map when the schedule is not published or is gone; active, non-deleted members only
toldAssignments(kind, scheduleId, fromDate): Promise<Map<number, MyScheduleEntry[]>>;
recordChanges(kind, scheduleId, changes: MemberChange[]): Promise<void>; // insert added, delete removed, in one transaction
publishedSingingScheduleIdsWithGroup(groupId: number, fromDate: string): Promise<number[]>;

// service
export async function reconcileSchedule(kind: ScheduleKind, scheduleId: number): Promise<MemberChange[]>; // sends, then records
export function reconcileInBackground(kind: ScheduleKind, scheduleId: number): void; // serialised per `${kind}:${scheduleId}` with a promise chain; errors logged
```

Rules pinned by the spec:
- Unpublish (`published` → `draft`) calls nothing: the log stays, so a later republish sends only differences.
- Delete of a published schedule: compute changes *before* the rows go (everyone's future told dates become `removed`), send, then delete the log rows for that schedule.
- `singing` current assignments come from the same three-way query as plan 2's `singingCandidates`, but for all members of one schedule (rows carry `member_id`), grouped per member and passed through `toSingingEntries`.
- Change detection key for an entry: `date|service|role`.

- [ ] **Step 1: Failing tests** (pure):

```ts
it('reports a first publish as all added', ...);                       // told empty
it('reports nothing when nothing changed', ...);                        // → []
it('puts a move in one change with both sides', () => {
  const changes = diffAssignments(new Map([[7, [e('2026-12-13')]]]), new Map([[7, [e('2026-12-06')]]]));
  expect(changes).toEqual([{ memberId: 7, added: [e('2026-12-13')], removed: [e('2026-12-06')] }]);
});
it('tells a member who is no longer on the schedule', ...);              // current lacks 7 → removed only
it('serialises two reconciles of the same schedule', async () => {
  // fake repository whose currentAssignments resolves after a tick; two reconcileInBackground calls → second sees the first's recordChanges, so send is called once with the added date
});
```

PG test: published preaching schedule, `currentAssignments` returns future slots per member; draft returns empty; `recordChanges` then `toldAssignments` round-trips.

- [ ] **Step 2: Run, see them fail.** `cd backend && REQUIRE_PG=1 npx vitest run src/services/__tests__/scheduleReconcile.test.ts src/repositories/__tests__/ScheduleNotificationRepository.pg.test.ts`
- [ ] **Step 3: Implement.** `reconcileSchedule` = current − told → `diffAssignments` → `scheduleNotifier.send(kind, changes, { firstPublish })` (Task 4) → `recordChanges`. `firstPublish` = told was empty for that member.
- [ ] **Step 4: Run, see them pass.**
- [ ] **Step 5: Commit** `feat(notifications): work out who is affected by a schedule change`

### Task 4: Sender (email, push, SMS with grouping)

**Files:**
- Create: `backend/src/services/scheduleNotifier.ts`
- Create: `backend/src/services/scheduleMessages.ts` (pure text builders)
- Create: `backend/src/repositories/NotificationRecipientsRepository.ts`
- Modify: `backend/src/services/EmailService.ts` (public `sendNotificationEmail(to: string, subject: string, text: string): Promise<void>` that appends the footer and builds escaped HTML like `sendBulkMessage`)
- Test: `backend/src/services/__tests__/scheduleMessages.test.ts`, `backend/src/services/__tests__/scheduleNotifier.test.ts`

**Interfaces:**
- Consumes: `MemberChange`, `ScheduleKind` (Task 3).
- Produces:

```ts
type Recipient = { memberId: number; phone: string | null; accounts: { userId: number; email: string; email_on: boolean; push_on: boolean; sms_on: boolean }[] };
NotificationRecipientsRepository.forMembers(memberIds: number[]): Promise<Map<number, Recipient>>; // active accounts only; members without accounts absent

// scheduleMessages.ts (pure)
export function emailFor(kind, change: MemberChange, firstPublish: boolean): { subject: string; text: string };
export function pushFor(kind, change, firstPublish): PushMessage; // up to 3 lines, then "…și încă N", url '/dashboard', tag `schedule-${kind}`
export function smsFor(changes: MemberChange[]): string;           // no diacritics, ≤ 160 chars

export const scheduleNotifier = {
  send(kind: ScheduleKind, changes: MemberChange[], firstPublishFor: Set<number>): Promise<void>;
  flushPendingSms(): Promise<void>; // for tests and graceful shutdown
};
export const SMS_GROUPING_MS = 5 * 60 * 1000;
```

Exact copy (Romanian; builder may polish wording but must keep facts and footer):
- Email subject, first publish: `Programare: ${kind === 'preaching' ? 'Predică și Îndemn' : 'Cântări'}`; change: `Modificare în programare`.
- Email body lines: `Ați fost programat:` / `Nu mai sunteți programat:` followed by `- ${role}, ${formatDay(date)} (${service})`.
- Email footer (always): `Puteți schimba oricând cum primiți anunțurile din Profilul Meu → Notificări.`
- Push title: first publish `Ați fost programat să slujiți`, change `S-a schimbat programarea dumneavoastră`.
- SMS example: `Programare: Predica, duminica 7 dec., Dimineata (+2 date). Detalii in aplicatie.`; removal: `Nu mai sunteti programat: duminica 7 dec., Dimineata. Detalii in aplicatie.`

Rules: email to each distinct address among accounts with `email_on`; push via `PushService.sendToUsers(userIds with push_on)`; SMS once per member if any account has `sms_on` and `phone` is set, through `smsService.sendMessage`. First-publish SMS goes at once; change SMS is merged per member in an in-memory map and sent `SMS_GROUPING_MS` after the *first* pending change. `pushNotifications.schedulePublished` is removed (this replaces it).

- [ ] **Step 1: Failing tests**: message builders (only the member's own dates; footer present; SMS ≤ 160 chars and ASCII-only for a 10-date change); notifier with fake timers: two change sends for member 7 within 5 minutes → one `smsService.sendMessage` call containing both; a member with two accounts (same email twice + one other) → two emails, one SMS; no phone → no SMS, email still sent; `smsService.sendMessage` throwing → no rejection from `send`.
- [ ] **Step 2: Run, see them fail.** `cd backend && npx vitest run src/services/__tests__/scheduleMessages.test.ts src/services/__tests__/scheduleNotifier.test.ts`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, see them pass.**
- [ ] **Step 5: Commit** `feat(notifications): send schedule changes by email, push and SMS`

### Task 5: Wire triggers and block regeneration

**Files:**
- Modify: `backend/src/services/ScheduleService.ts` (`generateSlots`, `updateSlot`, `updateStatus`, `deleteSchedule`)
- Modify: `backend/src/services/SingingGroupService.ts` (`generateSlots`, `updateScheduleStatus`, `deleteSchedule`, `updateSlotGroup`, `createManualOverride`, `deleteOverride`, `addSlotExtra`, `deleteSlotExtra`, `addMember`, `updateMember`, `removeMember`)
- Modify: `backend/src/services/pushNotifications.ts` (drop `schedulePublished`)
- Test: `backend/src/services/__tests__/ScheduleService.notifications.test.ts`, `backend/src/services/__tests__/SingingGroupService.notifications.test.ts`

**Interfaces:**
- Consumes: `reconcileInBackground`, `reconcileSchedule` (Task 3), repository `publishedSingingScheduleIdsWithGroup`.
- Needed lookups (add to the respective repositories if missing): `scheduleIdForSlot(slotId)`, `statusOf(scheduleId)`; for singing extras/overrides, the slot's schedule id.

Rules:
- `generateSlots` on a published schedule throws `ValidationError('Programarea este publicată. Treceți-o în ciornă înainte de a o genera din nou.')` (both kinds).
- `updateStatus(id, 'published')` → `reconcileInBackground` (preaching keeps its "only when it really changed to published" check; singing gets the same).
- Status to anything else → nothing.
- Each slot/override/extra edit → if its schedule is published, `reconcileInBackground(kind, id)` after the write.
- Group roster edits → `reconcileInBackground('singing', id)` for each id from `publishedSingingScheduleIdsWithGroup(groupId, today)`.
- `deleteSchedule` on a published schedule → `await reconcileSchedule(kind, id)` style "removed for everyone" *before* the delete (see Task 3 rule), then delete.
- Each trigger checks `isModuleOn('schedules' | 'songs')`; off → no notifications.

- [ ] **Step 1: Failing tests** (mocked repository + mocked reconcile): regenerate published → throws the message above and deletes nothing; publish → reconcile called once; unpublish → not called; slot edit on draft → not called, on published → called with the right kind/id; roster change → called for each published schedule with that group; delete published → removal computed before `delete`.
- [ ] **Step 2: Run, see them fail.** `cd backend && npx vitest run src/services/__tests__/ScheduleService.notifications.test.ts src/services/__tests__/SingingGroupService.notifications.test.ts`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Backend suite + `tsc`** → PASS.
- [ ] **Step 5: Commit** `feat(notifications): tell people when a published schedule changes`

### Task 6: Bulk email respects the email choice

**Files:**
- Modify: `backend/src/services/CommunicationService.ts` (`sendBulkEmail` query)
- Test: `backend/src/services/__tests__/CommunicationService.optout.pg.test.ts`

- [ ] **Step 1: Failing test**: three members (no account; account with email on; account with email off) → two emails sent, the opted-out one counted in `skipped`.
- [ ] **Step 2: Run, see it fail.**
- [ ] **Step 3: Implement**: select also `EXISTS (SELECT 1 FROM users u WHERE u.member_id = members.id AND u.is_active AND u.notify_email = false) AS opted_out`; filter those out and add them to `skipped`.
- [ ] **Step 4: Run, see it pass.**
- [ ] **Step 5: Commit** `feat(notifications): bulk email skips members who turned email off`

### Task 7: Profile section and one-time prompt

**Files:**
- Create: `frontend/src/lib/api/notificationPreferences.ts` (`get()`, `save({ email, push, sms })`)
- Create: `frontend/src/components/notifications/NotificationChoices.tsx` (the three big switches + "Nu vreau să fiu anunțat"; shared by both places)
- Create: `frontend/src/components/notifications/NotificationPreferencesSection.tsx` (profile)
- Create: `frontend/src/components/notifications/NotificationPrompt.tsx` (dialog)
- Modify: `frontend/src/app/dashboard/profile/page.tsx` (section "Notificări" above `PushNotificationsSection`)
- Modify: `frontend/src/app/dashboard/layout.tsx` (render `NotificationPrompt`)
- Modify: `CHANGELOG.md`
- Test: `frontend/src/lib/notificationChoices.test.ts` for a pure helper `choicesAfterToggle(current, key, on)` (turning "nimic" on clears all; turning any channel on clears "nimic")

**Interfaces:**
- Consumes: `GET/PUT /profile/me/notifications` (Task 1); `enablePush(publicKey)`, `syncExistingSubscription()` from `frontend/src/lib/pwa/push.ts`; `pushApi.getPublicKey()`.

Behaviour (copy fixed by the spec):
- Prompt shown when `hasMember && !promptAnswered`. Title: `Cum vreți să fiți anunțat când sunteți programat?` Email and push pre-checked, SMS unchecked. Buttons: `Salvează` and `Nu acum` (both save the shown choices, so the prompt never returns). Last line: `Puteți schimba oricând din Profilul Meu → Notificări.` After saving, a short confirmation repeating that line.
- Labels: `Email`, `Notificări pe telefon`, `SMS`, `Nu vreau să fiu anunțat`.
- When push is turned on and this device is not subscribed and push is supported, call `enablePush`; if the browser refuses, keep the account choice and show the existing "denied" hint.
- When `hasPhone` is false, the SMS switch is disabled with `Nu aveți un număr de telefon în fișa de membru.`
- Large text and touch targets (min-h-12), works at 375px.

CHANGELOG line: `- Members choose how they hear from the app (email, phone notifications, SMS, or nothing), once at their next login and any time in Profilul Meu → Notificări. People in a published preaching, exhortation or singing schedule are now told their own dates when it is published and when a change affects them; SMS for changes are grouped. A published schedule can no longer be regenerated without moving it back to draft. Bulk email skips members who turned email off.`

- [ ] **Step 1: Failing test** for `choicesAfterToggle`: `cd frontend && node --test src/lib/notificationChoices.test.ts` → FAIL.
- [ ] **Step 2: Implement** helper and components.
- [ ] **Step 3: Frontend tests, `npx tsc --noEmit`, `node scripts/release/scan-terms.mjs .`** → PASS, 0 matches.
- [ ] **Step 4: Check in the running app** (console SMS provider, local SMTP sink): new login shows the prompt once; profile saves; publish a seeded preaching schedule → the seeded member gets email + push; change one slot → only the two affected people get messages; two quick changes → one console SMS after ~5 min (shorten via a test-only env only if one already exists; otherwise check the unit test). At 375px width too.
- [ ] **Step 5: Commit** `feat(notifications): notification choices in profile and at first login`
