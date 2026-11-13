# "Programările mele" Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A logged-in member sees, on `/dashboard`, a read-only list of their own upcoming dates in published preaching/exhortation and singing schedules.

**Architecture:** One endpoint `GET /profile/me/schedules` (mounted with the existing `/profile` routes, so no module gate blocks it as a whole). A repository returns raw rows; a pure function decides singing participation (group membership, floating restriction, overrides, extras) the same way `backend/src/utils/singingGroupPdfExport.ts` does; the service checks the `schedules` and `songs` modules. The frontend card renders nothing when the list is empty.

**Tech Stack:** Express/TypeScript, `pg`, vitest (+ `ThrowawayPostgres` for SQL); Next.js, Tailwind, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-13-my-schedules-and-notifications-design.md` (section "2.")

**Depends on:** the agenda-module plan (uses `isModuleOn` from `backend/src/middleware/requireModule.ts`). Branch `feat/my-schedules-card` from `dev` after that PR is merged.

## Global Constraints

- Code in English; UI text in Romanian. Files under ~300–400 lines.
- The member id comes only from the caller's account (`users.member_id` of `req.user.id`); the route takes no ids.
- Only `status = 'published'` schedules, only dates from today (church local date, `localNow().date` from `backend/src/services/agendaDates.ts`).
- No other people's names in the response.
- CHANGELOG line under `## [Unreleased]`; `scan-terms` 0 matches before each commit.

## Review Focus

- A floating singer restricted to "Dimineata" must not see the "Seara" slot of their group. Pinned in Task 1.
- A singer replaced or removed by an override must not see that date; the replacement must. Pinned in Task 1.
- An extra who is also in the group sees the date once, not twice. Pinned in Task 1.
- An account with no linked member (staff) gets an empty list, not an error. Pinned in Task 2.
- A switched-off module hides its part only. Pinned in Task 2.

---

### Task 1: Singing participation rule (pure)

**Files:**
- Create: `backend/src/services/mySchedules.ts`
- Test: `backend/src/services/__tests__/mySchedules.test.ts`

**Interfaces:**
- Produces:

```ts
export type MyScheduleEntry = { date: string; service: string; kind: 'preaching' | 'singing'; role: string };

export type SingingCandidateRow = {
  slot_id: number; slot_date: string; service_label: string; group_name: string;
  via: 'group' | 'replacement' | 'extra';
  is_floating: boolean; service_restriction: string | null;
  overridden: boolean; // an override exists with original_member_id = this member
};

export function toSingingEntries(rows: SingingCandidateRow[]): MyScheduleEntry[]; // role = `Cântări – ${group_name}`, one entry per slot_id, sorted by date then service
export function sortEntries(entries: MyScheduleEntry[]): MyScheduleEntry[];       // by date, then service label
```

- [ ] **Step 1: Write the failing tests**

```ts
const base = { slot_id: 1, slot_date: '2026-12-06', service_label: 'Dimineata', group_name: 'Trupa A',
  via: 'group' as const, is_floating: false, service_restriction: null, overridden: false };

it('keeps a regular group member', () => {
  expect(toSingingEntries([base])).toEqual([{ date: '2026-12-06', service: 'Dimineata', kind: 'singing', role: 'Cântări – Trupa A' }]);
});
it('drops the other service for a floating singer with a restriction', () => {
  expect(toSingingEntries([{ ...base, service_label: 'Seara', is_floating: true, service_restriction: 'Dimineata' }])).toEqual([]);
});
it('keeps the restricted service itself', () => {
  expect(toSingingEntries([{ ...base, is_floating: true, service_restriction: 'Dimineata' }])).toHaveLength(1);
});
it('drops a member replaced or removed by an override', () => {
  expect(toSingingEntries([{ ...base, overridden: true }])).toEqual([]);
});
it('keeps a replacement and an extra', () => {
  expect(toSingingEntries([{ ...base, via: 'replacement' }, { ...base, slot_id: 2, via: 'extra' }])).toHaveLength(2);
});
it('lists a slot once when the member is both in the group and an extra', () => {
  expect(toSingingEntries([base, { ...base, via: 'extra' }])).toHaveLength(1);
});
```

- [ ] **Step 2: Run and see them fail**

Run: `cd backend && npx vitest run src/services/__tests__/mySchedules.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `toSingingEntries` and `sortEntries` in `mySchedules.ts` (the restriction rule is `via === 'group' && is_floating && service_restriction && service_restriction !== service_label` → drop; `via === 'group' && overridden` → drop).

- [ ] **Step 4: Run and see them pass** (same command). Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/mySchedules.ts backend/src/services/__tests__/mySchedules.test.ts
git commit -m "feat(schedules): rule for which singing dates belong to a member"
```

### Task 2: Repository, service, route

**Files:**
- Create: `backend/src/repositories/MySchedulesRepository.ts`
- Modify: `backend/src/services/mySchedules.ts` (add `MySchedulesService`)
- Modify: `backend/src/controllers/MemberProfileController.ts` (handler `getMySchedules`)
- Modify: `backend/src/routes/memberProfile.routes.ts` (`router.get('/me/schedules', authenticate, controller.getMySchedules)` — declare before any `/me/:param` route)
- Test: `backend/src/repositories/__tests__/MySchedulesRepository.pg.test.ts` (real PostgreSQL via `ThrowawayPostgres`, `describe.skipIf(!binDir)`, pattern of `src/access/__tests__/leaderRoleOnClaim.test.ts`), `backend/src/services/__tests__/mySchedules.test.ts`

**Interfaces:**
- Consumes: `toSingingEntries`, `sortEntries`, `MyScheduleEntry` (Task 1); `isModuleOn(key)` (agenda plan).
- Produces:

```ts
class MySchedulesRepository {
  memberIdForUser(userId: number): Promise<number | null>;
  preachingEntries(memberId: number, fromDate: string): Promise<MyScheduleEntry[]>; // kind 'preaching', role = schedule_role_types.name
  singingCandidates(memberId: number, fromDate: string): Promise<SingingCandidateRow[]>;
}
class MySchedulesService {
  constructor(repository?: MySchedulesRepository, moduleOn?: (key: ModuleKey) => Promise<boolean>);
  list(userId: number, today?: string): Promise<MyScheduleEntry[]>;
}
```

- Response: `{ success: true, data: MyScheduleEntry[] }`. Plan 3 reuses `preachingEntries`/`singingCandidates` shapes for its diffing.

`singingCandidates` is one `UNION ALL` over published `singing_group_schedules` with `slot_date >= $2`: (a) slots whose `singing_group_id` has the member in `singing_group_members` (`via 'group'`, with `is_floating`, `service_restriction`, `overridden = EXISTS(override with original_member_id = $1)`); (b) slots with an override `replacement_member_id = $1` (`via 'replacement'`); (c) slots with an extra `member_id = $1` (`via 'extra'`). All parameterised.

- [ ] **Step 1: Write the failing tests**

PG test, seeding one published and one draft schedule of each kind with invented members:
- `preachingEntries` returns the member's published future slot with role `'Predică'`, not the draft one, not a past date, not another member's slot.
- `singingCandidates` returns rows for group, replacement and extra cases with the right `via` and `overridden`, nothing from a draft schedule.

Service tests (mocked repository):

```ts
it('returns nothing for an account without a member', async () => {
  repository.memberIdForUser.mockResolvedValue(null);
  expect(await service.list(5, '2026-12-01')).toEqual([]);
});
it('leaves out singing when the songs module is off', async () => {
  moduleOn.mockImplementation(async key => key !== 'songs');
  await service.list(5, '2026-12-01');
  expect(repository.singingCandidates).not.toHaveBeenCalled();
  expect(repository.preachingEntries).toHaveBeenCalledWith(7, '2026-12-01');
});
it('leaves out preaching when the schedules module is off', ...);
it('merges both kinds sorted by date', ...);
```

- [ ] **Step 2: Run and see them fail**

Run: `cd backend && REQUIRE_PG=1 npx vitest run src/repositories/__tests__/MySchedulesRepository.pg.test.ts src/services/__tests__/mySchedules.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** repository, service (`today` defaults to `localNow().date`), controller handler, route.

- [ ] **Step 4: Run backend suite and type check**

Run: `cd backend && REQUIRE_PG=1 npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/repositories/MySchedulesRepository.ts backend/src/services/mySchedules.ts backend/src/controllers/MemberProfileController.ts backend/src/routes/memberProfile.routes.ts backend/src/repositories/__tests__/MySchedulesRepository.pg.test.ts backend/src/services/__tests__/mySchedules.test.ts
git commit -m "feat(schedules): endpoint with the caller's own upcoming dates"
```

### Task 3: Dashboard card

**Files:**
- Create: `frontend/src/lib/api/mySchedules.ts` (`mySchedulesApi.list(): Promise<MyScheduleEntry[]>` via `api.get('/profile/me/schedules')`)
- Create: `frontend/src/lib/mySchedules.ts` (`groupByMonth(entries): { month: string; entries: MyScheduleEntry[] }[]`, `formatEntryDay(iso: string): string` e.g. "duminică, 6 decembrie")
- Create: `frontend/src/lib/mySchedules.test.ts`
- Create: `frontend/src/components/schedules/MySchedulesCard.tsx`
- Modify: `frontend/src/app/dashboard/page.tsx` (render the card full-width above the card grid of the member section)
- Modify: `CHANGELOG.md`

**Interfaces:**
- Consumes: response shape from Task 2.

- [ ] **Step 1: Write the failing tests** (`node --test`)

```ts
test('groupByMonth keeps order and groups by month', () => {
  const out = groupByMonth([{ date: '2026-12-06', ... }, { date: '2026-12-20', ... }, { date: '2027-01-03', ... }]);
  assert.deepEqual(out.map(g => [g.month, g.entries.length]), [['decembrie 2026', 2], ['ianuarie 2027', 1]]);
});
test('formatEntryDay reads in Romanian without shifting the day', () => {
  assert.equal(formatEntryDay('2026-12-06'), 'duminică, 6 decembrie');
});
```

- [ ] **Step 2: Run and see them fail**: `cd frontend && node --test src/lib/mySchedules.test.ts` → FAIL.

- [ ] **Step 3: Implement** helpers (UTC-based formatting like `formatDay` in `backend/src/services/pushNotifications.ts`) and the card, following `MemberProjectsCard.tsx`: hidden on empty list or error; title "Programările mele", subtitle "Când sunteți programat să slujiți"; each row in large text: day (bold), service, role (e.g. "Predică", "Îndemn", "Cântări – Trupa A"); month headings; no buttons.

CHANGELOG line: `- Members now see on their home page a "Programările mele" card with their own upcoming dates in published preaching, exhortation and singing schedules (read-only).`

- [ ] **Step 4: Tests, type check, leak scan**

Run: `cd frontend && npm test && npx tsc --noEmit && cd .. && node scripts/release/scan-terms.mjs .`
Expected: PASS, 0 matches.

- [ ] **Step 5: Check in the running app** with a seeded member who is in a published schedule (preaching and a singing group, one floating with restriction): the card lists only their dates; a member with none sees no card; a draft schedule does not appear. Check at 375px width too.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/api/mySchedules.ts frontend/src/lib/mySchedules.ts frontend/src/lib/mySchedules.test.ts frontend/src/components/schedules/MySchedulesCard.tsx frontend/src/app/dashboard/page.tsx CHANGELOG.md
git commit -m "feat(schedules): Programările mele card on the member home page"
```
