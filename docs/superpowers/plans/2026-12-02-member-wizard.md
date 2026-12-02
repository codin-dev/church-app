# Member Add Wizard and Per-Section Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the long add/edit member forms with a type-first add wizard (dependent vs registered member), per-card edit modals on the member page, and a step-by-step edit wizard.

**Architecture:** One pure form model (`lib/memberForm.ts`) owns the form state, section field lists, payload building and validation. Five section components render fields from that model and are reused by the add wizard, the edit wizard and the edit modal. A dashboard wizard frame reuses `useWizard`. Frontend only; no backend change.

**Tech Stack:** Next.js App Router, React client components, Tailwind, `node --test` with type stripping for unit tests.

**Spec:** `docs/superpowers/specs/2026-12-02-member-wizard-design.md`

## Global Constraints

- All code, names, comments, test titles in English; every user-facing string in Romanian.
- No backend change; `birth_date` and `gender` stay required.
- Files under ~300–400 lines.
- Create uses `POST /members` (`manage_members`) or `POST /families/:id/dependents`; edit uses `PUT /members/:id` (`edit_members`), sending only the edited section's fields.
- No "Membru înregistrat" checkbox anywhere in add or edit; status changes only via the existing promote / status dialogs.
- Work in worktree `../church-app-member-wizard` (sibling of the main checkout), branch `feat/member-wizard`. Never touch the main checkout.
- `CHANGELOG.md` gets one line under `## [Unreleased]`.
- Tests: `cd frontend && npm test`, `cd frontend && npx tsc --noEmit`.

## Review Focus

1. Dates from the API arrive as ISO timestamps (`1990-05-10T00:00:00.000Z`); inputs need `YYYY-MM-DD` without shifting a day — `memberToForm` test pins it.
2. A phone typed as `0712345678` must be normalised to `+40712345678`, and an unfixable one must block the step with the Romanian error — `validateMemberSection` test pins it.
3. A modal for one section must not send other sections' fields (COALESCE would keep them, but a stale empty string would overwrite) — `formToPayload` test with `['contact']` pins only `email`, `phone_number`.
4. Spouse fields are dropped when marital status is not married; membership fields dropped when not registered — `formToPayload` tests.
5. Dependent saved with family link + phone: the family endpoint ignores phone/email, so a follow-up `memberApi.update` must send them — Task 3 browser check.

---

### Task 1: Form model

**Files:**
- Create: `frontend/src/lib/memberForm.ts`
- Test: `frontend/src/lib/memberForm.test.ts`

**Interfaces:**
- Produces:
  - `type MemberSection = 'personal' | 'contact' | 'address' | 'church' | 'notes'`
  - `interface MemberForm` — every editable member field as `string` (dates `YYYY-MM-DD`, floor/apartment as strings), `gender: 'M' | 'F' | ''`, `marital_status: 'S'|'M'|'W'|'D'`, `member_method: 'B'|'T'`, `is_registered_member: boolean`.
  - `emptyMemberForm(isRegistered: boolean): MemberForm` (marital `'S'`, method `'B'`, gender `''`).
  - `memberToForm(member: Member): MemberForm`
  - `SECTION_FIELDS: Record<MemberSection, (keyof MemberForm)[]>` — personal: first_name, last_name, birth_date, gender, marital_status, spouse_name, spouse_religion; contact: email, phone_number; address: the 7 `address_*`; church: member_since, member_method, baptism_date, baptism_church, baptised_by; notes: notes.
  - `formToPayload(form: MemberForm, sections: MemberSection[]): Partial<Member>`
  - `validateMemberSection(section: MemberSection, form: MemberForm): string | null`
  - `normalizePhoneInForm(form: MemberForm): MemberForm` (returns the form with a normalised phone, unchanged if already E.164 or empty).

- [ ] **Step 1: Write the failing tests** (import `./memberForm.ts`, style of `eventFormPayload.test.ts`)

```ts
test('memberToForm keeps the calendar day of ISO dates', () => {
  const form = memberToForm({ ...baseMember, birth_date: '1990-05-10T00:00:00.000Z', member_since: undefined } as Member);
  assert.equal(form.birth_date, '1990-05-10');
  assert.equal(form.member_since, '');
});
test('formToPayload sends only the requested sections', () => {
  const payload = formToPayload({ ...emptyMemberForm(true), first_name: 'Ion', email: 'ion@example.com', phone_number: '' }, ['contact']);
  assert.deepEqual(Object.keys(payload).sort(), ['email']);
});
test('formToPayload drops spouse fields when not married', () => {
  const p = formToPayload({ ...emptyMemberForm(true), marital_status: 'S', spouse_name: 'Ana' }, ['personal']);
  assert.equal('spouse_name' in p, false);
});
test('formToPayload drops membership fields for a dependent', () => {
  const p = formToPayload({ ...emptyMemberForm(false), member_since: '2020-01-01' }, ['church']);
  assert.equal('member_since' in p, false);
  assert.equal('member_method' in p, false);
});
test('formToPayload turns floor and apartment into numbers', () => {
  const p = formToPayload({ ...emptyMemberForm(true), address_floor: '3', address_appartment_no: '' }, ['address']);
  assert.equal(p.address_floor, 3);
  assert.equal('address_appartment_no' in p, false);
});
test('validateMemberSection requires the basic personal fields', () => {
  assert.equal(validateMemberSection('personal', emptyMemberForm(false)), 'Completează prenumele.');
  const ok = { ...emptyMemberForm(false), first_name: 'Ion', last_name: 'Exemplu', birth_date: '2015-02-01', gender: 'M' as const };
  assert.equal(validateMemberSection('personal', ok), null);
  assert.equal(validateMemberSection('personal', { ...ok, gender: '' }), 'Alege genul.');
  assert.equal(validateMemberSection('personal', { ...ok, birth_date: '2999-01-01' }), 'Data nașterii nu poate fi în viitor.');
});
test('validateMemberSection rejects a phone it cannot fix', () => {
  assert.equal(validateMemberSection('contact', { ...emptyMemberForm(true), phone_number: '12' }), 'Format invalid. Folosiți formatul: +40XXXXXXXXX');
  assert.equal(validateMemberSection('contact', { ...emptyMemberForm(true), phone_number: '0712345678' }), null);
  assert.equal(normalizePhoneInForm({ ...emptyMemberForm(true), phone_number: '0712345678' }).phone_number, '+40712345678');
});
test('validateMemberSection checks the email shape', () => {
  assert.equal(validateMemberSection('contact', { ...emptyMemberForm(true), email: 'nu-e-email' }), 'Adresa de email nu este validă.');
});
```

Other personal messages: `'Completează numele.'`, `'Completează data nașterii.'`.

- [ ] **Step 2: Run** `cd frontend && node --test src/lib/memberForm.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement `frontend/src/lib/memberForm.ts`.** Dates: take `value.slice(0, 10)` when it matches `^\d{4}-\d{2}-\d{2}`. Phone uses `isValidE164` / `normalizeRomanianPhone` from `./phoneValidator.ts` (check that import works under `node --test`; if `phoneValidator` imports with `@/`, inline-import only what is needed). `formToPayload` omits empty strings; `is_registered_member` is never in a section payload.
- [ ] **Step 4: Run** the test file — Expected: all PASS. Then `npm test` — all PASS.
- [ ] **Step 5: Commit** `feat(members): form model for the member wizard and section edits`

### Task 2: Section components, wizard frame, review

**Files:**
- Create in `frontend/src/components/members/form/`: `fieldStyles.ts` (shared input/label class strings), `PersonalSection.tsx`, `ContactSection.tsx`, `AddressSection.tsx`, `ChurchSection.tsx`, `NotesSection.tsx`, `DashboardWizardFrame.tsx`, `MemberReview.tsx`

**Interfaces:**
- Consumes: Task 1 types.
- Produces:
  - `type SectionProps = { form: MemberForm; onChange: (patch: Partial<MemberForm>) => void; idPrefix: string }` — every section takes it; `idPrefix` keeps input ids unique (`${idPrefix}-first-name`).
  - `ContactSection` validates the phone on blur (shows the error below the field, as today).
  - `ChurchSection` shows member since + method only when `form.is_registered_member`; accepts optional `onPromote?: () => void` — when given and the form is a dependent, renders "Este aparținător. Îl poți înscrie ca membru:" + button "Promovează la membru înregistrat".
  - `DashboardWizardFrame` props: `{ eyebrow: string; title: string; intro: string; backHref: string; backLabel: string; steps: string[]; step: number; maxVisited: number; error: string; loading: boolean; submitLabel: string; loadingLabel: string; reviewedOnce: boolean; topRef; onBack; onNext; onSubmit; onJump: (step: number) => void; children }`. Look copied from `app/dashboard/certificates/request/page.tsx` header; step labels ≤ `maxVisited` are buttons calling `onJump`. Step 0 back button is a link to `backHref` labelled "Renunță".
  - `MemberReview` props: `{ form: MemberForm; sections: { section: MemberSection; title: string; step: number }[]; onEdit: (step: number) => void }` — label/value rows, empty values shown as "—", "Modifică" link per group. Gender shown "Masculin"/"Feminin"; marital and method with the labels from the old forms.

Field labels, placeholders and hints are those of the current `app/dashboard/members/new/page.tsx`.

- [ ] **Step 1:** Implement the files.
- [ ] **Step 2: Run** `cd frontend && npx tsc --noEmit` — Expected: no errors.
- [ ] **Step 3: Commit** `feat(members): shared member form sections and dashboard wizard frame`

### Task 3: Add wizard

**Files:**
- Replace: `frontend/src/app/dashboard/members/new/page.tsx`
- Create: `frontend/src/components/members/add/MemberTypeChoice.tsx`, `DependentStep.tsx`, `FamilyPicker.tsx`

**Interfaces:**
- Consumes: Tasks 1–2; `memberApi.create`, `familyApi.getAllStats`, `familyApi.addDependent` (returns the created member in `data`, with `id`).
- Produces: route `/dashboard/members/new?type=dependent|member`.

Behaviour:
- Step 0 "Pe cine adaugi?": two large buttons. Aparținător — "Frecventează biserica, dar nu e membru înscris: copii, aparținători, persoane care se pregătesc de botez. Doar datele de bază." Membru înregistrat — "Membru al bisericii, cu date de contact și de botez." `?type=` skips step 0. Changing type keeps typed values.
- Dependent steps `['Tip', 'Date']`: first name, last name, birth date, gender; a collapsed `<details>` "Adaugă telefon sau email (opțional)" with `ContactSection`; a checkbox "Este copilul unei familii din biserică?" that reveals `FamilyPicker` (combobox like the member search in the certificate wizard, filtering by `family_name` and `head_name` with `normalizeForSearch`). Submit label "Salvează aparținătorul". With family: `addDependent`, then `memberApi.update(id, formToPayload(form, ['contact']))` only when that payload is non-empty. Without family: `memberApi.create({ ...formToPayload(form, ['personal', 'contact']), is_registered_member: false })`. The personal fields shown are only the four basic ones (no marital status for dependents; default `'S'`).
- Member steps `['Tip', 'Date personale', 'Contact și adresă', 'Biserică', 'Verificare']`; submit "Salvează membrul" → `memberApi.create({ ...formToPayload(form, ['personal','contact','address','church']), is_registered_member: true })`.
- Validation per step via `validateMemberSection`; phone normalised before save. On success `router.push('/dashboard/members/' + id)`. On API error show the backend `message` (fallback "Nu am putut salva. Încearcă din nou.") in the frame's error box.
- Eyebrow "Membri · adăugare", title "Adaugă o persoană", back link "← Membri" to `/dashboard/members`.

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Run** `npx tsc --noEmit` — no errors.
- [ ] **Step 3: Browser check** (local dev, ports per project): add a dependent without family → lands on its page, "Membru înregistrat: Nu". Add a dependent with family + phone → family page lists it as child, member page shows the phone. Add a member through all steps; "Modifică" in review jumps back and "Continuă" returns to review.
- [ ] **Step 4: Commit** `feat(members): add wizard that starts with dependent or registered member`

### Task 4: Edit wizard

**Files:**
- Replace: `frontend/src/app/dashboard/members/[id]/edit/page.tsx`
- Create: `frontend/src/components/members/edit/NotesAndMinistryStep.tsx`

**Interfaces:**
- Consumes: Tasks 1–2; `memberApi.getById/update`, `ministryRolesApi.getAll/getMemberRoles/setMemberRoles`.

Behaviour: steps `['Date personale', 'Contact și adresă', 'Biserică', 'Note și slujire', 'Verificare']`, prefilled with `memberToForm`; `maxVisited` starts at the last step so every label is clickable. `NotesAndMinistryStep` holds `NotesSection`, the ministry roles checklist (male members only, logic moved from the old page) and the "Cont & Acces" block as the old page renders it (admin-only link to Utilizatori). Registration status shown read-only at the top of the Biserică step ("Membru înregistrat" / "Aparținător"). Save: `memberApi.update(id, formToPayload(form, all five sections))`, then `setMemberRoles` for male members; go to `/dashboard/members/[id]`. Eyebrow "Membri · editare", title = member full name, back "← Înapoi la membru".

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Run** `npx tsc --noEmit` — no errors.
- [ ] **Step 3: Browser check:** change the phone and a ministry role, save, both persist.
- [ ] **Step 4: Commit** `feat(members): step-by-step edit wizard`

### Task 5: Per-card editing on the member page

**Files:**
- Modify: `frontend/src/app/dashboard/members/[id]/page.tsx` (shrink: move cards out)
- Create in `frontend/src/components/members/detail/`: `SectionCard.tsx`, `PersonalCard.tsx`, `ContactCard.tsx`, `AddressCard.tsx`, `ChurchCard.tsx`, `SpouseCard.tsx`, `NotesCard.tsx`, `EditSectionModal.tsx`

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces: `SectionCard` props `{ title: string; onEdit?: () => void; children }` — renders the card and, when `onEdit` is set, a pencil button "Modifică" (`aria-label="Modifică {title}"`). `EditSectionModal` props `{ member: Member; section: MemberSection; title: string; onClose: () => void; onSaved: () => void; onPromote?: () => void }`.

Behaviour:
- Cards Informații Personale, Contact, Adresă, Informații Biserică, Note get `onEdit` only with `hasPermission('edit_members')`. The spouse card stays read-only; its data is edited through the personal modal (spouse fields inline when married).
- Modal: `role="dialog"`, `aria-modal`, title "Modifică: {title}", Esc and backdrop close, buttons "Salvează" / "Anulează". Validates with `validateMemberSection`, normalises the phone, sends `formToPayload(form, [section])`, shows backend errors inside the modal, then `onSaved` reloads the member.
- Biserică modal for a dependent passes `onPromote` that closes the modal and opens the existing promote dialog.
- Notes card always rendered for `edit_members` users, empty state "Nicio notă."; otherwise only when notes exist.
- Header link "Editare" → "Editează pas cu pas" (same href).
- Page target: under ~400 lines.

- [ ] **Step 1:** Extract the cards with no behaviour change; `npx tsc --noEmit` passes; page looks identical.
- [ ] **Step 2:** Add `EditSectionModal` and the pencils.
- [ ] **Step 3: Browser check:** edit Contact on a member → only contact changes; personal modal with marital "Căsătorit/ă" shows spouse fields; dependent's Biserică modal → promote button opens the promote dialog; add a note to a member without notes.
- [ ] **Step 4: Commit** `feat(members): edit each card of the member page in a modal`

### Task 6: Changelog and final checks

**Files:**
- Modify: `CHANGELOG.md` under `## [Unreleased]`: one line, English, for installers, e.g. "Adding a member starts by choosing a dependent (only the basic data) or a registered member, in steps; each card on the member page can be edited on its own."

- [ ] **Step 1:** Add the line.
- [ ] **Step 2: Run** `cd frontend && npm test && npx tsc --noEmit` and `node scripts/release/scan-terms.mjs .` — Expected: tests pass, no type errors, `0 match(es)`.
- [ ] **Step 3: Run** `grep -rn "new-first-name\|members/new" frontend/tests` and update any Playwright spec that drives the old forms.
- [ ] **Step 4: Commit** `docs: changelog for the member wizard`
