# Agenda as a Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a church switch the agenda off in Settings → modules, like the other modules; data is kept.

**Architecture:** Add `agenda` to the existing module lists (backend `modules.ts`, frontend `lib/modules.ts`). The existing gate (`mountModuleGates`) then blocks `/agenda` routes, the sidebar hides the entry, `ModuleGate` blocks the page. The only thing that runs without a request is the evening reminder timer; it must skip (and not claim) reminders while the module is off.

**Tech Stack:** Express/TypeScript, vitest; Next.js, `node --test` for `frontend/src/lib`.

**Spec:** `docs/superpowers/specs/2026-11-13-my-schedules-and-notifications-design.md` (section "1. Agenda as a module")

## Global Constraints

- Code in English; UI text in Romanian.
- Branch `feat/agenda-module` cut from `dev`; PR into `dev`, squash merge. Never commit to `dev`/`main`.
- One line under `## [Unreleased]` in `CHANGELOG.md`, for the people who install the app.
- `node scripts/release/scan-terms.mjs .` reports 0 matches before every commit.
- Nothing is deleted: switching off never touches agenda tables.

## Review Focus

- Reminders while the module is off: `claimReminders` must not run, otherwise turning the module back on loses that evening's reminders silently. Pinned in Task 1.
- Phone calendar feed (`/agenda/feed/:token.ics`) while off: blocked by the gate (403), which is the expected behaviour; covered by the existing gate test once the key is listed. Pinned in Task 1 (prefix list test).
- A stored `disabled_modules` list from an older version without `agenda` keeps the agenda on. Existing `knownModules` behaviour; no new test needed.
- Look-alike page paths (`/dashboard/agendas`) are not treated as the agenda. Pinned in Task 2.

---

### Task 1: Backend module key and reminder guard

**Files:**
- Modify: `backend/src/modules/modules.ts` (add `'agenda'` to `MODULE_KEYS`, `agenda: ['/agenda']` to `MODULE_ROUTE_PREFIXES`)
- Modify: `backend/src/middleware/requireModule.ts` (add `isModuleOn`)
- Modify: `backend/src/services/AgendaService.ts` (third constructor dependency; guard in `sendDueReminders`)
- Test: `backend/src/services/__tests__/AgendaService.test.ts`, `backend/src/middleware/__tests__/requireModule.test.ts`

**Interfaces:**
- Produces: `export async function isModuleOn(key: ModuleKey): Promise<boolean>` in `requireModule.ts` (same cached settings read as `requireModule`). Plans 2 and 3 reuse it.
- Produces: `new AgendaService(repository?, notifications?, moduleOn: () => Promise<boolean> = () => isModuleOn('agenda'))`.

- [ ] **Step 1: Write the failing tests**

In `AgendaService.test.ts` (build the service with a third argument `vi.fn(async () => true)` in `beforeEach`, keep existing tests green):

```ts
it('sends no reminders and claims none while the agenda module is off', async () => {
  service = new AgendaService(repository as unknown as AgendaRepository, notifications as never, async () => false);
  expect(await service.sendDueReminders(new Date('2026-10-28T17:00:00Z'))).toBe(0);
  expect(repository.claimReminders).not.toHaveBeenCalled();
  expect(notifications.remind).not.toHaveBeenCalled();
});
```

In `requireModule.test.ts`:

```ts
it('gates the agenda routes, the phone feed included', async () => {
  store.disabled_modules = '["agenda"]';
  expect((await fetch(`${gatedUrl}/api/v1/agenda`)).status).toBe(403);
  expect((await fetch(`${gatedUrl}/api/v1/agenda/feed/${'a'.repeat(48)}.ics`)).status).toBe(403);
});

it('isModuleOn follows the stored list', async () => {
  store.disabled_modules = '["agenda"]';
  expect(await isModuleOn('agenda')).toBe(false);
  expect(await isModuleOn('songs')).toBe(true);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `cd backend && npx vitest run src/services/__tests__/AgendaService.test.ts src/middleware/__tests__/requireModule.test.ts`
Expected: FAIL (`isModuleOn` not exported; agenda route returns 200; reminders claimed).

- [ ] **Step 3: Implement**

Add the key and prefix; add `isModuleOn`; in `sendDueReminders` return `0` before `claimReminders` when `await this.moduleOn()` is false (check after the hour check, so mornings stay free of settings reads).

- [ ] **Step 4: Run the backend suite and type check**

Run: `cd backend && REQUIRE_PG=1 npm test && npx tsc --noEmit`
Expected: all pass (existing tests that loop over `MODULE_KEYS` now include `agenda`).

- [ ] **Step 5: Commit**

```bash
git add backend/src/modules/modules.ts backend/src/middleware/requireModule.ts backend/src/services/AgendaService.ts backend/src/services/__tests__/AgendaService.test.ts backend/src/middleware/__tests__/requireModule.test.ts
git commit -m "feat(agenda): make the agenda a module that can be switched off"
```

### Task 2: Frontend module, menu and changelog

**Files:**
- Modify: `frontend/src/lib/modules.ts` (key, label, paths)
- Modify: `frontend/src/components/sidebar/menuConfig.ts:101` (add `module: 'agenda'`)
- Modify: `CHANGELOG.md` (one line under `## [Unreleased]`)
- Test: `frontend/src/lib/modules.test.ts`

**Interfaces:**
- Consumes: backend key `'agenda'` from Task 1 (the keys must match).

- [ ] **Step 1: Write the failing test** (add to the existing tests)

```ts
assert.equal(moduleForPath('/dashboard/agenda'), 'agenda');
// and in the look-alike test list:
'/dashboard/agendas'
```

- [ ] **Step 2: Run it and see it fail**

Run: `cd frontend && node --test src/lib/modules.test.ts`
Expected: FAIL (`null !== 'agenda'`).

- [ ] **Step 3: Implement**

`MODULE_KEYS` gets `'agenda'` (same order as the backend). Label: `agenda: { title: 'Agenda', description: 'Calendarul întâlnirilor și vizitelor conducerii, cu mementouri și legătură cu calendarul telefonului.' }`. Paths: `agenda: ['/dashboard/agenda']` (the dashboard layout's `ModuleGate` then blocks the page by path; no page change needed). Menu item gets `module: 'agenda'`.

CHANGELOG line: `- The agenda can now be switched off in Settings → Modules, like the other modules; its events are kept and come back when it is switched on again. While it is off, reminders are not sent and the phone calendar link stops updating.`

- [ ] **Step 4: Run frontend tests, type check and the leak scan**

Run: `cd frontend && npm test && npx tsc --noEmit && cd .. && node scripts/release/scan-terms.mjs .`
Expected: tests pass, no type errors, 0 matches.

- [ ] **Step 5: Check it in the running app**

Switch the agenda off in Setări → Module: the menu entry disappears, `/dashboard/agenda` shows the "modul nu este activ" message; switch it on: everything is back with the old events.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/modules.ts frontend/src/lib/modules.test.ts frontend/src/components/sidebar/menuConfig.ts CHANGELOG.md
git commit -m "feat(agenda): agenda switch in settings and hidden menu entry"
```
