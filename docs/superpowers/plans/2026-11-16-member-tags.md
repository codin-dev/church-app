# Member Tags Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Church-wide tags on members (any number per member), put from the member record and the members list,
filterable in the list and the export, recorded in the member's history, never shown to the member.

**Architecture:** Two tables (`member_tags`, `member_tag_assignments`) in migration 087; the assignment table gets the
existing `audit_row_change()` trigger with `tag_added` / `tag_removed` actions that store the tag *name* in the audit
row. A `MemberTagRepository` → `MemberTagService` → `MemberTagController` stack serves `/member-tags` and
`PUT /members/:id/tags`. `MemberRepository.findAll` gains a `tagIds` filter and returns each row's tags, which the
list and the enhanced export reuse.

**Tech Stack:** Express/TypeScript, raw SQL (`pg`), vitest (+ `ThrowawayPostgres` for `.pg.test.ts`), Next.js App
Router, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-16-member-tags-design.md`

## Global Constraints

- Code, identifiers, comments, test titles, commits in English; UI text in Romanian (copy below is exact).
- No real church/person/town/domain anywhere; seeds use invented names. `node scripts/release/scan-terms.mjs .` → 0 matches before each commit.
- Files under ~300-400 lines: new UI goes in new components, not into `frontend/src/app/dashboard/members/[id]/page.tsx` (already 863 lines).
- Work on branch `feat/member-tags` cut from `dev` in a worktree (`superpowers:using-git-worktrees`): the main checkout has the user's uncommitted changes on `dev` — never touch them.
- Tag name: trimmed, 1-60 chars. Uniqueness on `name_key = normalizeForSearch(name)` (`backend/src/utils/stringUtils.ts`: lower case, diacritics stripped).
- Built-in tag: name «Necesită actualizare», `system_key = 'needs_update'`; renamable, not deletable.
- Access: see tags = `view_members`; set a member's tags and create a tag = `edit_members`; rename/delete = `manage_members`.
- Tags never appear in `/members/me`, Profil, public endpoints, emails. `MemberRepository.findById` / `findByUserId` are NOT changed.
- Multi-tag filter = members having **any** of the tags.
- No bulk (multi-member) tagging in this plan.
- `CHANGELOG.md` is documentation, so its line is in English (exact text in Task 7).

## Review Focus

1. Deleting a tag that many members have → each member's history says «a scos eticheta „X”» with the old name (the service deletes assignments before the tag, inside one transaction with the audit actor). Test in Task 2.
2. Creating «necesita actualizare» when «Necesită actualizare» exists → refused with «Există deja eticheta „Necesită actualizare”»; the picker offers the existing tag instead. Tests in Tasks 2 and 5.
3. `tags=` query with junk (`tags=abc,1;DROP`) → ignored ids, parameterised SQL, no 500. Test in Task 3.
4. Merging two duplicate members that share a tag → the kept member has it once, no PK violation. Test in Task 4.
5. A user with only `view_members` → sees chips but no edit button / row action, and `PUT /members/:id/tags` → 403. Tests in Tasks 3 and 6.

---

### Task 1: Migration, audit trigger, history wording

**Files:**
- Create: `backend/migrations/087_member_tags.sql`
- Modify: `backend/src/audit/history.ts` (actions `tag_added` / `tag_removed`)
- Test: `backend/src/audit/__tests__/memberTags.pg.test.ts`, `backend/src/audit/__tests__/history.test.ts`

**Interfaces:**
- Produces: tables `member_tags(id SERIAL PK, name VARCHAR(60) NOT NULL, name_key VARCHAR(60) NOT NULL UNIQUE, system_key VARCHAR(40) UNIQUE, created_by INT → users ON DELETE SET NULL, created_at, updated_at)` and `member_tag_assignments(member_id INT → members ON DELETE CASCADE, tag_id INT → member_tags ON DELETE CASCADE, assigned_by INT → users ON DELETE SET NULL, assigned_at TIMESTAMPTZ DEFAULT NOW(), PRIMARY KEY(member_id, tag_id))`, index on `tag_id`.
- Produces: audit rows `entity_type='member'`, `entity_id = subject_member_id = member_id`, `action IN ('tag_added','tag_removed')`, `changes = {"tag": {"from": <name|null>, "to": <name|null>}}`.

- [ ] **Step 1: Write the failing pg test** `memberTags.pg.test.ts` (pattern: `notificationPreferences.pg.test.ts`, `pg.start('088')`):
  - `it('ships the built-in tag')`: `SELECT name, name_key, system_key FROM member_tags` → `[{ name: 'Necesită actualizare', name_key: 'necesita actualizare', system_key: 'needs_update' }]`.
  - `it('records adding and removing a tag in the member history')`: insert member, insert assignment, delete it → two `audit_log` rows with `subject_member_id = member`, actions `tag_added` then `tag_removed`, `changes.tag` = `{from:null,to:'Necesită actualizare'}` then `{from:'Necesită actualizare',to:null}`.
- [ ] **Step 2: Run** `cd backend && REQUIRE_PG=1 npx vitest run src/audit/__tests__/memberTags.pg.test.ts` → FAIL (table missing).
- [ ] **Step 3: Write the migration.** Tables, index, seed row (`ON CONFLICT (system_key) DO NOTHING`), `CREATE OR REPLACE FUNCTION audit_row_change()` copied from 057 (check later migrations 059/078/079 for the newest body and copy *that*) with a new branch:
  ```sql
  ELSIF TG_TABLE_NAME = 'member_tag_assignments' THEN
    action := CASE TG_OP WHEN 'INSERT' THEN 'tag_added' WHEN 'DELETE' THEN 'tag_removed' END;
    IF action IS NULL THEN RETURN NULL; END IF;
    changes := jsonb_build_object('tag', jsonb_build_object(
      'from', CASE WHEN TG_OP = 'DELETE' THEN to_jsonb((SELECT name FROM member_tags WHERE id = (rec ->> 'tag_id')::INT)) END,
      'to',   CASE WHEN TG_OP = 'INSERT' THEN to_jsonb((SELECT name FROM member_tags WHERE id = (rec ->> 'tag_id')::INT)) END));
    PERFORM audit_record('member', (rec ->> 'member_id')::INT, (rec ->> 'member_id')::INT, action, changes);
  ```
  plus `CREATE TRIGGER audit_member_tag_assignments AFTER INSERT OR DELETE ON member_tag_assignments FOR EACH ROW EXECUTE FUNCTION audit_row_change();`. Header comment explains the tables and that the name is stored because tags can be renamed/deleted.
- [ ] **Step 4: Run** the pg test → PASS.
- [ ] **Step 5: history.ts.** In `history.test.ts` add `it('words tag changes on the member page')`: rows `tag_added` with `{tag:{from:null,to:'Vizită'}}` → entry text contains `a pus eticheta „Vizită”`; `tag_removed` → `a scos eticheta „Vizită”`; `changes` = `[{ label: 'Etichetă', from: null, to: 'Vizită' }]`. Run → FAIL. Implement: in `rowChanges` a `tag_` branch returning `{ field: \`tag-${row.id}\`, label: 'Etichetă', from, to }`; in `describe`, exclude `tag_` rows from the `member` lookup and, when the group has only tag rows, text `a pus eticheta „X”` / `a scos eticheta „X”` (several: `a schimbat etichetele`). Run → PASS.
- [ ] **Step 6: Commit** `feat(tags): member tag tables, audit trigger and history wording`.

### Task 2: Repository and service

**Files:**
- Create: `backend/src/repositories/MemberTagRepository.ts`, `backend/src/services/MemberTagService.ts`
- Test: `backend/src/services/__tests__/MemberTagService.pg.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface MemberTag { id: number; name: string; systemKey: string | null; memberCount: number }
  export interface TagRef { id: number; name: string }
  class MemberTagService {
    list(): Promise<MemberTag[]>                               // ORDER BY system_key IS NULL, name
    create(name: string, actor: AuditActor): Promise<MemberTag>
    rename(id: number, name: string, actor: AuditActor): Promise<MemberTag>
    remove(id: number, actor: AuditActor): Promise<{ removedFrom: number }>
    setMemberTags(memberId: number, tagIds: number[], actor: AuditActor): Promise<TagRef[]>
    addSystemTag(memberId: number, systemKey: 'needs_update', actor: AuditActor): Promise<void> // used by the update-request plan
    tagsForMembers(memberIds: number[]): Promise<Map<number, TagRef[]>>
  }
  ```
  `AuditActor` / `withAuditActor` from `backend/src/audit/actor.ts`. Writes run inside `withAuditActor`.

- [ ] **Step 1: Write failing tests:**
  - `create` trims, rejects `''` and >60 chars (`ValidationError('Numele etichetei trebuie să aibă între 1 și 60 de caractere')`), rejects folded duplicate: `create('necesita ACTUALIZARE')` → `ValidationError('Există deja eticheta „Necesită actualizare”')`.
  - `rename` of the system tag works; to an existing folded name → same error.
  - `remove` of the system tag → `ValidationError('Eticheta „…” vine cu aplicația și nu poate fi ștearsă. O puteți redenumi.')`; `remove` of a tag on 2 members → `{ removedFrom: 2 }` and both members have a `tag_removed` audit row with the old name and the actor's name.
  - `setMemberTags(m, [a, b])` then `[b, c]` → audit: added a, b; removed a, added c; returns `[b, c]` sorted by name; unknown tag id → `ValidationError('Etichetă inexistentă')`; deleted member → `NotFoundError`.
  - `addSystemTag` twice → one assignment.
- [ ] **Step 2: Run** `REQUIRE_PG=1 npx vitest run src/services/__tests__/MemberTagService.pg.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `remove`: in one transaction `DELETE FROM member_tag_assignments WHERE tag_id=$1` then `DELETE FROM member_tags WHERE id=$1` (so the trigger still reads the name). `setMemberTags`: diff current vs wanted, delete/insert only the difference. Unique violation on `name_key` mapped to the duplicate error.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(tags): member tag repository and service`.

### Task 3: Routes, list filter, export

**Files:**
- Create: `backend/src/controllers/MemberTagController.ts`, `backend/src/routes/memberTag.routes.ts`
- Modify: `backend/src/index.ts` (mount `/member-tags`), `backend/src/routes/member.routes.ts` (`PUT /:id/tags`), `backend/src/repositories/MemberRepository.ts` (`MemberFilters.tagIds?: number[]`, rows get `tags: TagRef[]`), `backend/src/controllers/MemberController.ts` and `ReportController.ts` (parse `tags`), `backend/src/services/ReportService.ts` (column «Etichete»)
- Test: `backend/src/routes/__tests__/memberTags.routes.test.ts`, `backend/src/utils/__tests__/parseTagIds.test.ts`

**Interfaces:**
- Consumes: `MemberTagService` (Task 2).
- Produces: `GET /member-tags` (`view_members`) → `{ success, data: MemberTag[] }`; `POST /member-tags` `{name}` (`edit_members`); `PUT /member-tags/:id` `{name}` and `DELETE /member-tags/:id` (`manage_members`); `GET /members/:id/tags` (`view_members`) → `{ success, data: TagRef[] }`; `PUT /members/:id/tags` `{tagIds:number[]}` (`edit_members`) → same shape. `GET /members?tags=1,2` and `/reports/members/enhanced-export?tags=1,2`. `parseTagIds(raw: unknown): number[] | undefined` in `backend/src/utils/parseTagIds.ts`.

- [ ] **Step 1: Failing tests.** `parseTagIds`: `'1,2'`→`[1,2]`; `'abc,1;DROP'`→`[]`→ treated as undefined; `undefined`→`undefined`; duplicates removed. Route test (pattern `memberDataAccess.routes.test.ts`, service mocked): `view_members` only → GET 200, POST/PUT tags 403; `view_members` → GET `/members/5/tags` 200; `edit_members` → POST 201, PUT `/members/5/tags` 200, DELETE `/member-tags/3` 403; `manage_members` → DELETE 200; body `tagIds: ['x']` → 400.
- [ ] **Step 2: Run** `npx vitest run src/routes/__tests__/memberTags.routes.test.ts src/utils/__tests__/parseTagIds.test.ts` → FAIL.
- [ ] **Step 3: Implement** routes/controller (express-validator like `member.routes.ts`, actor from `req.user`). In `findAll`: `tagIds` → `EXISTS (SELECT 1 FROM member_tag_assignments a WHERE a.member_id = members.id AND a.tag_id = ANY($n::int[]))`; after the page query, attach `tags` via `MemberTagService.tagsForMembers`. Export: column header «Etichete», value names joined with `', '`. Check `MemberImportService` ignores the unknown column on re-import; if not, make it ignore «Etichete».
- [ ] **Step 4: Add** to the existing pg tests for members (or a new `MemberRepositoryTags.pg.test.ts`): `findAll({ tagIds: [a] })` returns only tagged members, with `tags` filled; `findById` result has no `tags` key.
- [ ] **Step 5: Run** all new tests → PASS; `npx tsc --noEmit` → no errors.
- [ ] **Step 6: Commit** `feat(tags): tag routes, members list filter and export column`.

### Task 4: Merge carries tags, seeder

**Files:**
- Modify: `backend/src/services/DiagnosticsService.ts` (`mergeMembers`), `backend/seeds/index.ts`
- Create: `backend/seeds/modules/memberTags.ts`
- Test: `backend/src/services/__tests__/memberStatusAndMerge.guards.test.ts` or a new `mergeMembersTags.pg.test.ts`

- [ ] **Step 1: Failing test:** both members have tag A, removed one also has B → kept member has A and B once; no error.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** in the merge transaction: `INSERT INTO member_tag_assignments (member_id, tag_id, assigned_by) SELECT $keep, tag_id, assigned_by FROM member_tag_assignments WHERE member_id = $remove ON CONFLICT DO NOTHING; DELETE FROM member_tag_assignments WHERE member_id = $remove;`
- [ ] **Step 4: Seeder** `memberTags.ts`: create «Vizită pastorală» and «Necesită clarificarea membralității», put them and the built-in tag on a few seeded members (deterministic `rng`), registered in `seeds/index.ts` like the other modules. Run the seed locally (ports from local dev) and the coverage check: no table reported empty.
- [ ] **Step 5: Run** test → PASS. **Commit** `feat(tags): merge keeps tags; seed example tags`.

### Task 5: Frontend API and tag picker

**Files:**
- Create: `frontend/src/lib/memberTagApi.ts`, `frontend/src/lib/tagMatch.ts`, `frontend/src/lib/tagMatch.test.ts`, `frontend/src/components/members/tags/TagPicker.tsx`, `frontend/src/components/members/tags/TagChips.tsx`
- Modify: `frontend/src/types/index.ts` (`Member.tags?: TagRef[]`, `MemberTag`, `TagRef`), `frontend/src/lib/memberApi.ts` (`tags?: number[]` param)

**Interfaces:**
- Produces: `memberTagApi.list()`, `.forMember(memberId)`, `.create(name)`, `.rename(id, name)`, `.remove(id)`, `.setForMember(memberId, tagIds)`; `foldTagName(s: string): string`, `matchTags(tags: MemberTag[], query: string): { matches: MemberTag[]; exact: MemberTag | null }`; `<TagPicker memberId initial={TagRef[]} onSaved={(tags: TagRef[]) => void} onClose />`; `<TagChips tags={TagRef[]} max?: number />` («+N» beyond `max`).

- [ ] **Step 1: Failing test** `tagMatch.test.ts`: `foldTagName('  Necesită ACTUALIZARE ')` → `'necesita actualizare'`; `matchTags(tags, 'necesita')` returns the built-in first and `exact: null`; `matchTags(tags, 'necesită actualizare')` → `exact` set.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/lib/tagMatch.test.ts` → FAIL; implement; → PASS.
- [ ] **Step 3: Build** `TagPicker`: modal, search box (placeholder «Caută sau scrie o etichetă nouă»), checkbox list of matches, button «Creează eticheta „{query}”» shown only when `query` is non-empty and `exact` is null, buttons «Salvează» / «Renunță». Server duplicate error shown inline. `TagChips`: small rounded neutral chips.
- [ ] **Step 4: Commit** `feat(tags): tag picker and chips`.

### Task 6: Member record, members list, filters, export page, settings page

**Files:**
- Create: `frontend/src/components/members/tags/MemberTagsCard.tsx`, `frontend/src/app/dashboard/settings/member-tags/page.tsx`
- Modify: `frontend/src/app/dashboard/members/[id]/page.tsx` (render `<MemberTagsCard>` above «Status»; only an import and one line), `MembersTable.tsx`, `MembersMobileList.tsx` (chips under the name, `max=3`), `MemberActionsMenu.tsx` (item «Etichete», icon `Tag`, hidden without `edit_members`), `MembersFilters.tsx` + `frontend/src/app/dashboard/members/page.tsx` (multi-select «Etichete», passes `tags`), `frontend/src/app/dashboard/members/import-export/page.tsx` (same filter on export), `frontend/src/app/dashboard/settings/page.tsx` (`SettingsLinkCard` «Etichete membri» — «Redenumiți sau ștergeți etichetele puse pe membri», shown with `manage_members`)

- [ ] **Step 1:** `MemberTagsCard memberId`: title «Etichete», chips or «Nicio etichetă», button «Modifică» (only with `edit_members`) opening `TagPicker`; loads with `memberTagApi.forMember(memberId)` (`GET /members/:id/tags`, Task 3).
- [ ] **Step 2:** list chips + row action + filter + export filter as listed above.
- [ ] **Step 3:** settings page: table «Etichetă · Membri · Acțiuni»; «Redenumește» inline; «Șterge» confirmation «Eticheta „{name}” este pusă pe {n} membri. O ștergeți de pe toți?»; built-in row shows «Vine cu aplicația» and no delete.
- [ ] **Step 4: Verify in the browser** (local dev, seeded data): put/remove a tag from the record and from the list row; filter by two tags; export with the filter and see the «Etichete» column; sign in as a user with only `view_members` and confirm no edit controls; open Profil as a member and confirm no tags. `cd frontend && npm test && npx tsc --noEmit` → pass.
- [ ] **Step 5: Commit** `feat(tags): tags on the member record, list, filters, export and settings`.

### Task 7: Changelog, full checks, PR

- [ ] **Step 1:** `CHANGELOG.md` under `## [Unreleased]`: `- Member tags: put them on a member from the record or the members list, filter and export by them; the built-in tag «Necesită actualizare» ships with the app.`
- [ ] **Step 2:** Run `cd backend && REQUIRE_PG=1 npm test && npx tsc --noEmit`, `cd frontend && npm test && npx tsc --noEmit`, `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`, `node scripts/release/scan-terms.mjs .` → all pass, 0 matches.
- [ ] **Step 3:** `/security-review` on the branch; fix confirmed findings.
- [ ] **Step 4:** Commit; ask the user before pushing and opening the PR into `dev` (squash merge).
