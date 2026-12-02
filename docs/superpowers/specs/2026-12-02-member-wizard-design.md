# Member add wizard and per-section editing — design

Date: 2026-12-02. Approach A picked by the user; design awaiting approval.

## Intent

Staff who manage members (secretary, admin, pastor: `manage_members` to create, `edit_members` to edit) add two
kinds of people: **dependents** (`is_registered_member = false`, e.g. a member's child) and **registered members**.
Today `/dashboard/members/new` is one long form that assumes a registered member; the "Membru înregistrat" checkbox
sits at the very end, under the baptism fields. Adding a dependent, the more frequent and simpler case, is the
harder one. Editing is the same long form at `/dashboard/members/[id]/edit`.

Success: adding a dependent takes one screen with only the mandatory fields; adding a member walks through short,
clear steps; changing one category of a member's data is done from the member page without leaving it.

## Goals

- Adding: a wizard whose first question is "who are you adding?" — dependent or registered member.
- Dependent path: only the mandatory fields (first name, last name, birth date, gender), the same as the
  "Adaugă Aparținător Nou" modal on the family page. No baptism, contact or address.
- Member path: short steps ending with a review.
- Editing from the member page per category, in a modal.
- Editing everything step by step, when the user chooses it.

## Non-goals

- No backend change. `birth_date` and `gender` stay NOT NULL.
- No change to the promote dialog ("Promovează la Membru Înregistrat"), the status/departure dialog, tags, families
  card, documents, update requests, or account creation on the member page.
- Not fixing the existing `COALESCE` update semantics (a field cannot be cleared back to NULL).

## Anti-goals

- Two copies of the same form fields (wizard vs modal) drifting apart.
- Files over ~300–400 lines; the current edit page (593) and member page (878) must not grow.
- Reusing the public wizard frame as is: its "Cerere online · fără cont" banner and "Pagina principală" link are
  wrong inside the dashboard.

## Approaches considered

- **A. Type-first wizard + per-section edit modals + step-by-step edit wizard (picked by the user).** Shared
  section components feed the wizard steps, the modals and the edit wizard. Most work, but solves add and edit, and
  shrinks the big files.
- B. One page with a dependent/member switch at the top that hides sections. Fast, but not a wizard and editing
  stays a long page.
- C. Wizard only for adding. Least work; leaves editing untouched, which the user asked to change.

## Design

### Shared pieces (`frontend/src/components/members/form/`)

- `memberFormTypes.ts`: the form state type (all member fields as strings/booleans), `emptyMemberForm`,
  `memberToForm(member)`, and `formToPayload(form, fields)` that turns a subset of fields into the API payload
  (empty strings → `undefined`, floor/apartment → numbers, spouse fields only when married, membership fields only
  when registered). Phone normalisation via `lib/phoneValidator`.
- Section components, each rendering only its fields and taking `{ form, onChange, errors }`:
  - `PersonalSection` — first name, last name, birth date (max today), gender, marital status; spouse name and
    religion appear inline when married.
  - `ContactSection` — email, phone (with the existing blur validation and +40 hint).
  - `AddressSection` — city, street, number, block, stairway, floor, apartment.
  - `ChurchSection` — member since + entry method (only when the member is registered), then baptism date,
    church, baptised by. **No "Membru înregistrat" switch** (see "Registration status").
  - `NotesSection` — notes.
- `validateMemberSection(section, form)` returns the first Romanian error message or null; used by the wizard
  steps, the modals and before submit.
- `MemberReview` — read-only summary grouped by section, each group with a "Modifică" link that jumps to its step.

### Dashboard wizard frame (`components/members/form/DashboardWizardFrame.tsx`)

Same look as the certificate request wizard (`/dashboard/certificates/request`): dark header with title, intro and
progress bars, "PASUL X DIN N", error box, back / continue buttons. Banner text and back link are props (e.g.
"← Membri"). Step logic reuses `useWizard` from `components/public/wizard/useWizard.ts` (UI-agnostic). Step labels
in the header are clickable for steps already visited.

### Add: `/dashboard/members/new`

Step 1 "Pe cine adaugi?": two large cards.

- **Aparținător** — "Frecventează biserica, dar nu e membru înscris: copii, aparținători, persoane care se
  pregătesc de botez. Doar datele de bază."
- **Membru înregistrat** — "Membru al bisericii, cu date de contact și de botez."

The choice can be preset with `?type=dependent` / `?type=member` (skips step 1).

**Dependent path** (2 steps: Tip → Date):
Dependents are not only children: they include adults who attend, contribute or prepare for baptism but have not
joined yet (user, 2026-12-02).

- Fields: first name, last name, birth date, gender (same as `AddDependentModal`).
- Optional, collapsed "Adaugă telefon sau email (opțional)": phone and email, for adult attenders who need to be
  reached. Closed by default so the screen stays minimal.
- Optional, off by default: "Este copilul unei familii din biserică?" — when ticked, a family picker (search over `familyApi.getAllStats()` by family/head name).
  The label says plainly it is a child link, because `POST /families/:id/dependents` always creates a child
  relationship to both parents and copies the parents' address. With a family chosen, that endpoint is used, then any phone/email via `memberApi.update` (it
  returns the new member with its id); otherwise `POST /members` with `is_registered_member: false`. Other
  relations (an adult attender in a family) stay on the family page as today.
- Button "Salvează aparținătorul"; on success go to the new member's page.

**Member path** (5 steps: Tip → Date personale → Contact și adresă → Biserică → Verificare):
- Contact and address share one step (both optional, short).
- Biserică: `ChurchSection`; the member is created with `is_registered_member: true`; member since optional as today.
- Verificare: `MemberReview`, then "Salvează membrul". On success go to the new member's page.

Switching type after step 1 keeps the shared fields already typed.

### Edit from the member page (`/dashboard/members/[id]`)

- Each data card (Informații Personale incl. spouse, Contact, Adresă, Informații Biserică, Note) gets a pencil
  button "Modifică" in its header, shown only with `edit_members`.
- It opens `EditSectionModal` with that one section component, prefilled. "Salvează" sends **only that section's
  fields** via `memberApi.update` (backend supports partial updates), shows backend errors in the modal, then
  refreshes the member. Esc / backdrop / "Anulează" close it.
- The header's existing "Editează" button becomes "Editează pas cu pas" and goes to the edit wizard.
- The member page is split while touching it: cards move into components under `components/members/detail/`.

### Edit wizard: `/dashboard/members/[id]/edit`

Replaces the current long form. Steps: Date personale → Contact și adresă → Biserică → Note și slujire →
Verificare. Prefilled; any step reachable from the header. "Note și slujire" holds notes, ministry roles (male
members only, as today, `ministryRolesApi.setMemberRoles`) and the "Cont & Acces" info/link as the current page
shows it. Saves everything on the last step, then returns to the member page.

Ministry roles are not part of any per-card modal (not shown as a card today); they stay in the edit wizard.

### Registration status (decision)

The type is chosen once, at step 1 of adding. Afterwards registration status changes only through the flows already
on the member page: "Promovează la Membru Înregistrat" (defaults member since to today) and "Actualizează Status
Membru". The edit modal and edit wizard show it read-only; for a dependent, the Biserică modal/step shows a short
line with a button that opens the promote dialog. This drops the old edit page's raw checkbox, which bypassed the
promote dialog's defaults and could trip the leader guard in `MemberService.update` with an unhandled error.
Dependents get the same cards and steps as members: their contact or baptism data may come later.

### Notes card

The Note card is always shown to users with `edit_members` (empty state "Nicio notă."), so notes can be added from
the member page; others still see it only when notes exist.

## Constraints

- All UI text Romanian; all code English (AGENTS.md).
- Permissions unchanged: create needs `manage_members`, edit needs `edit_members`, enforced by the backend.
- Changes to `frontend/` need a `## [Unreleased]` line in `CHANGELOG.md`.
- Branch `feat/member-wizard` from `dev`, in its own worktree (`../church-app-member-wizard`); PR into `dev`. The
  main checkout is used by another session (`feat/family-non-member-spouse`).
- Spouse name stays on the member (`spouse_name`, `spouse_religion`) as today; no sync with the family-level
  non-member spouse name being built on `feat/family-non-member-spouse`.

## Left to the builder

- Exact component split and file names inside the folders above.
- Family picker UI (the member combobox in the certificate wizard is the model).
- Tests: unit tests for `formToPayload` and `validateMemberSection`; update any frontend tests that target the old
  new/edit forms.
