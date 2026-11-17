# Member Data Update Request Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From a member's record, the secretary asks the member to update their data by SMS, email (both sent by the app) or WhatsApp (opened on the secretary's device), using four templates edited in Settings; sending puts the tag «Necesită actualizare» on the member and writes the history.

**Architecture:** One migration adds the templates table (with defaults), the requests log and an audit trigger on the log. A pure module renders templates (short text with `{field}`, email HTML with `data-field` spans as in certificates). Two services: `MemberUpdateRequestTemplateService` (list/save/reset/preview) and `MemberUpdateRequestService` (dialog context + send). The frontend gets a settings page and a dialog on the member record.

**Tech Stack:** Express/TypeScript, raw SQL (`pg`), sanitize-html/htmlparser2 (already used by `certificateText.ts`), vitest + `ThrowawayPostgres`; Next.js App Router, Tailwind, `node --test` for frontend utils.

**Spec:** `docs/superpowers/specs/2026-11-16-member-update-request-design.md`

## Global Constraints

- Code, identifiers, comments, test titles, commits in English; only user-facing text in Romanian.
- No real church, person, town or domain anywhere (use `exemplu.ro`, invented names). `node scripts/release/scan-terms.mjs .` reports 0 matches before every commit (unlink the two `node_modules` symlinks while it runs, relink after).
- The link comes from `publicUrlConfig().frontendUrl`; the church name from `displayChurchName(settings.church_name)`; the secretary is `settings.secretary_member_id` (picked in Slujitori biserică → Semnatari documente), with name `first_name last_name` and phone `phone_number` from `members`.
- Default texts address the member with «dumneavoastră», start with «Pace», never say what is missing, need no gender variants.
- Sending needs `edit_members`; template editing needs `manage_members`.
- Migration is `backend/migrations/088_member_update_requests.sql` (dev already has two `087_*` files; that is not this plan's to fix).
- Files under ~300-400 lines. `frontend/src/app/dashboard/members/[id]/page.tsx` is already 866 lines: add only the button and the dialog mount there.
- One line under `## [Unreleased]` in `CHANGELOG.md`.

## Decisions taken in this plan (builder's calls from the spec)

- **Field syntax.** Short templates are plain text with `{prenume}` style fields (the field chips insert `{key}`). Email templates use the rich text editor's `<span data-field="key">Label</span>` chips, exactly like certificates. The email subject is plain text with `{key}` fields.
- **Email links.** In emails, `link_activare` renders as a button-like link «Activează contul» and `link_site` as «Intră în cont» (inline-styled `<a>`), as the spec says. The plain-text part of the email shows `Activează contul: <url>`.
- **Variant.** «are cont» = a `users` row exists for the member (whatever its state). A pending or deactivated account gets a warning in the dialog, since the member cannot log in yet.
- **Recent request.** No rate limit. The dialog shows the last request («Ultima cerere: 12.11.2026, pe SMS și WhatsApp.») so the secretary sees a repeat before sending.
- **WhatsApp opening.** The GET returns a ready `whatsappUrl`; the dialog opens it synchronously inside the click handler (before any `await`), so mobile browsers do not block it, then POSTs.
- **Failures.** SMS/email that fail are reported per channel and not recorded. The tag and the log rows are written only for channels that went out (WhatsApp counts as opened). Nothing is written when every channel failed.
- **Seeds.** `member_update_requests` gets a small seed module (3 members, with the tag), so the history and the tag filter have something to show locally.

## Review Focus

1. A member whose email is a placeholder (`isPlaceholderEmail`) or invalid has no email channel: an email is never sent to it.
2. Phone numbers in every stored form (`0722 123 456`, `+40722123456`, `0040722123456`, a foreign `+44…`) give a correct `wa.me` number (`40722123456`, `44…`).
3. A WhatsApp tick plus SMS/email: the WhatsApp tab opens even on a phone (no `await` before `window.open`), and an SMS failure does not lose the WhatsApp record.
4. Template text with HTML (`<script>`, `<a href="javascript:">`, `onerror`) saved through the API never reaches an email: bodies are sanitized on save and on render; a short text is sent as typed but the SMS/WhatsApp channels are plain text.
5. A member edited by someone without `edit_members`, or templates edited without `manage_members`, gets 403; a member id above int4 or a deleted member gets 400/404, not 500.

---

### Task 1: Tables, default templates, history wording

**Files:**
- Create: `backend/migrations/088_member_update_requests.sql`
- Modify: `backend/src/audit/history.ts` (request rows next to the tag rows)
- Test: `backend/src/audit/__tests__/memberUpdateRequests.pg.test.ts`, `backend/src/audit/__tests__/history.test.ts`

**Interfaces:**
- Produces: tables `member_update_request_templates(key PK VARCHAR(30) CHECK IN ('short_no_account','short_with_account','email_no_account','email_with_account'), subject TEXT NULL, default_subject TEXT NULL, body TEXT NOT NULL, default_body TEXT NOT NULL, updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())` and `member_update_requests(id SERIAL PK, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE, channel VARCHAR(10) NOT NULL CHECK IN ('sms','email','whatsapp'), sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`, index on `(member_id, sent_at DESC)`.
- Produces: audit action `update_request_sent` with changes `{"channel": {"from": null, "to": "sms"|"email"|"whatsapp"}}`, entity `member`, subject the member (trigger `AFTER INSERT` on `member_update_requests`, function `audit_member_update_request()`, same shape as `audit_member_tag_change()` in 087).

- [ ] **Step 1: Write the failing pg test** (`pg.start('089')`): inserting two request rows (sms, whatsapp) under `withAuditActor` in one transaction writes two `audit_log` rows with action `update_request_sent`, `subject_member_id` = the member, `changes` `{ channel: { from: null, to: 'sms' } }`; the four template keys exist with `body = default_body`, the email ones with subject «Actualizarea datelor din registrul bisericii», the short ones with `subject IS NULL`; `short_no_account` body starts with «Pace, {prenume}! Datele dumneavoastră din registrul bisericii sunt incomplete» and contains `{link_activare}`, `short_with_account` contains `{link_site}` and not `{link_activare}`.
- [ ] **Step 2: Run it.** `cd backend && REQUIRE_PG=1 npx vitest run src/audit/__tests__/memberUpdateRequests.pg.test.ts` → FAIL (relation does not exist).
- [ ] **Step 3: Write the migration.** Default short texts, verbatim (lines joined with `\n`, no trailing newline):

  `short_no_account`:
  ```
  Pace, {prenume}! Datele dumneavoastră din registrul bisericii sunt incomplete și am avea nevoie de ajutorul dumneavoastră să le actualizăm.
  Le puteți completa direct pe site: activați-vă contul aici {link_activare}, apoi completați datele la Profil.
  Dacă preferați o fișă pe hârtie, sunați-mă la {secretar_telefon} și v-o dau personal.
  Mulțumesc! {secretar_nume}, secretar {biserica}
  ```
  `short_with_account`: the same with the second line `Le puteți completa direct pe site: intrați în cont pe {link_site} și completați datele la Profil.`

  Email bodies (HTML, spans labelled as in Task 2's `UPDATE_REQUEST_FIELDS`): paragraphs «Pace, [prenume]!», the incompleteness sentence, «Le puteți completa direct pe site: activați-vă contul, apoi completați datele la Profil.» (with account: «Le puteți completa direct pe site: intrați în cont și completați datele la Profil.»), a paragraph holding only the `link_activare` (resp. `link_site`) field, «Dacă preferați o fișă pe hârtie, sunați-mă la [secretar_telefon] și v-o dau personal.», «Mulțumesc!<br>[secretar_nume], secretar [biserica]». Insert with `ON CONFLICT (key) DO NOTHING`, `default_* = *`.
- [ ] **Step 4: Write the failing history tests** in `history.test.ts`: one entry from rows `update_request_sent` sms + email + `tag_added` «Necesită actualizare» in one tx reads `Secretar a trimis cererea de actualizare a datelor pe SMS și email`, with changes `[{label:'Cerere de actualizare', from:null, to:'SMS'}, {…'Email'}, {label:'Etichetă', from:null, to:'Necesită actualizare'}]` (order as rows sort today); a single whatsapp row reads `… pe WhatsApp`.
- [ ] **Step 5: Implement in `history.ts`.** `CHANNEL_LABELS = { sms: 'SMS', email: 'email', whatsapp: 'WhatsApp' }` for the sentence (change values use `SMS`, `Email`, `WhatsApp`); `isRequestRow`; exclude request rows from the `member` lookup like tag rows; a branch before the tag branch: when there are request rows, `what = 'a trimis cererea de actualizare a datelor pe ' + list` (list joined with `, ` and a last ` și `); `rowChanges` branch for `update_request_` with field `request-${row.id}`.
- [ ] **Step 6: Run** `REQUIRE_PG=1 npx vitest run src/audit` → PASS.
- [ ] **Step 7: Commit** `feat(update-requests): tables, default texts and history wording`.

### Task 2: Template rendering (pure)

**Files:**
- Create: `backend/src/services/updateRequestText.ts`
- Test: `backend/src/services/__tests__/updateRequestText.test.ts`

**Interfaces:**
- Consumes: `sanitizeTemplateHtml`, `renderTemplate` from `certificateText.ts`; `phoneDigitVariants` from `utils/contactOwner.ts`.
- Produces:
  - `type TemplateKey = 'short_no_account' | 'short_with_account' | 'email_no_account' | 'email_with_account'`, `TEMPLATE_KEYS: TemplateKey[]` (that order), `isTemplateKey(v: string): v is TemplateKey`, `isEmailKey(k: TemplateKey): boolean`.
  - `UPDATE_REQUEST_FIELDS: CertificateField[]` = `prenume` «Prenumele membrului», `nume` «Numele membrului», `biserica` «Numele bisericii», `link_site` «Adresa site-ului», `link_activare` «Linkul de activare a contului», `secretar_nume` «Numele secretarului», `secretar_telefon` «Telefonul secretarului».
  - `type UpdateRequestValues = Record<'prenume'|'nume'|'biserica'|'link_site'|'link_activare'|'secretar_nume'|'secretar_telefon', string>`.
  - `SAMPLE_VALUES: UpdateRequestValues` (Ana, Popescu Ana, Biserica Exemplu, `https://exemplu.ro`, `https://exemplu.ro/claim-account`, Ion Ionescu, 0722 000 000).
  - `renderShort(text: string, values): string` — replaces `{key}` for known keys only, leaves others as typed.
  - `renderEmail(subject: string, bodyHtml: string, values): { subject: string; html: string; text: string }` — subject via `renderShort` with `\r\n` removed; html via `renderTemplate` with link fields swapped for `<a href="…" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;border-radius:8px;text-decoration:none">Activează contul</a>` / «Intră în cont» (URL attribute-escaped); text = paragraphs as text separated by blank lines, `<br>` as newline, link fields as `Activează contul: <url>` / `Intră în cont: <url>`.
  - `whatsappNumber(phone: string): string | null` — digits; leading `00` dropped; `0…` → `40…`; fewer than 8 digits → null.
  - `whatsappUrl(phone: string, text: string): string | null` → `https://wa.me/<number>?text=<encodeURIComponent(text)>`.
  - `MAX_SHORT = 1000`, `MAX_SUBJECT = 200`, `MAX_EMAIL_BODY = 50000`.

- [ ] **Step 1: Write the failing tests:** `renderShort('Pace, {prenume}! {necunoscut}', SAMPLE_VALUES)` → `'Pace, Ana! {necunoscut}'`; the email render of a body with `<span data-field="link_activare">x</span>` contains `href="https://exemplu.ro/claim-account"` and `>Activează contul</a>`, its text contains `Activează contul: https://exemplu.ro/claim-account`; a body with `<script>alert(1)</script><img src=x onerror=a()>` renders with neither `<script` nor `onerror`; a subject `'Date\r\n{prenume}'` → `'DateAna'`; `whatsappNumber` for `'0722 123 456'`, `'+40722123456'`, `'0040722123456'` → `'40722123456'`, `'+44 7700 900123'` → `'447700900123'`, `'123'` → null; `whatsappUrl('0722123456', 'Pace, Ana!\nx')` → `'https://wa.me/40722123456?text=Pace%2C%20Ana!%0Ax'`.
- [ ] **Step 2: Run** `npx vitest run src/services/__tests__/updateRequestText.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement** `updateRequestText.ts` (link swap: render with unique tokens as the link values, then replace each token with the anchor).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(update-requests): render the request texts`.

### Task 3: Templates service and routes

**Files:**
- Create: `backend/src/services/MemberUpdateRequestTemplateService.ts`, `backend/src/controllers/MemberUpdateRequestController.ts`, `backend/src/routes/memberUpdateRequest.routes.ts`
- Modify: `backend/src/index.ts` (mount at `config.server.apiPrefix`, next to `memberTagRoutes`)
- Test: `backend/src/services/__tests__/MemberUpdateRequestTemplateService.pg.test.ts`, `backend/src/routes/__tests__/memberUpdateRequest.routes.test.ts`

**Interfaces:**
- Produces: `MemberUpdateRequestTemplateService` with
  - `list(): Promise<{ templates: TemplateView[]; fields: CertificateField[] }>` where `TemplateView = { key: TemplateKey; subject: string | null; body: string; isDefault: boolean; updatedAt: string | null; updatedByName: string | null }`, templates in `TEMPLATE_KEYS` order, `fields` = `UPDATE_REQUEST_FIELDS` (the frontend takes the chips from here).
  - `get(key: TemplateKey): Promise<{ subject: string | null; body: string }>`.
  - `save(key: string, input: { subject?: unknown; body?: unknown }, userId: number): Promise<void>` — short: body string, trimmed, 1..`MAX_SHORT`, else «Textul mesajului trebuie să aibă între 1 și 1000 de caractere»; email: subject 1..`MAX_SUBJECT` («Subiectul emailului trebuie să aibă între 1 și 200 de caractere»), body not blank (`isBlankHtml`) and ≤ `MAX_EMAIL_BODY` («Textul emailului nu poate fi gol»), stored through `sanitizeTemplateHtml`. Unknown key → `ValidationError('Model de mesaj necunoscut')`.
  - `reset(key: string, userId: number): Promise<void>`.
  - `preview(key: string, input: { subject?: unknown; body?: unknown }): Promise<{ subject: string | null; body: string }>` — rendered with `SAMPLE_VALUES` but `biserica` from settings and links from `publicUrlConfig()`; email body returned as HTML.
- Produces routes (all `authenticate`; ids `isInt({ min: 1, max: MAX_DB_ID })`):
  - `GET /member-update-request-templates` (manage_members)
  - `PUT /member-update-request-templates/:key` (manage_members)
  - `POST /member-update-request-templates/:key/reset` (manage_members)
  - `POST /member-update-request-templates/:key/preview` (manage_members)
  - Task 5 adds the two member routes to the same file.

- [ ] **Step 1: Write the failing service tests:** list returns four templates, all `isDefault`; saving a short body changes it, `isDefault` false and `updatedByName` set, reset restores it; a short body of 1001 chars and an empty email subject are refused with the messages above; a saved email body with `<script>` is stored without it; preview of `short_no_account` contains `https://exemplu.ro/claim-account` when `PUBLIC_URL=https://exemplu.ro` (set via `setSavedDomain('exemplu.ro')` and restored after).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the service. **Step 4: Run** → PASS.
- [ ] **Step 5: Write the failing route tests** (mocked service, as in `memberTags.routes.test.ts`): `edit_members` alone gets 403 on all four; `manage_members` gets 200; unknown permission set gets 403.
- [ ] **Step 6: Implement** controller and routes, mount them. **Step 7: Run** → PASS.
- [ ] **Step 8: Commit** `feat(update-requests): edit the request templates`.

### Task 4: Sending service

**Files:**
- Create: `backend/src/services/MemberUpdateRequestService.ts`, `backend/src/repositories/MemberUpdateRequestRepository.ts`
- Modify: `backend/src/utils/smsService.ts` (add `isReady`), `backend/src/services/EmailService.ts` (add `isConfigured`, `sendHtmlEmail`)
- Test: `backend/src/services/__tests__/MemberUpdateRequestService.pg.test.ts`

**Interfaces:**
- Consumes: Task 2 render functions, Task 3 `get`, `MemberTagService.addSystemTag(memberId, 'needs_update', actor)`, `contactClaimant`, `phoneDigitVariants`, `isPlaceholderEmail`, `DocumentSignatoriesService`/`settings.secretary_member_id`, `withAuditActor`.
- Produces:
  - `SMSService.isReady(): Promise<boolean>` — after `initialize()`: provider present and configured, or `NODE_ENV === 'development'`.
  - `EmailService.isConfigured(): Promise<boolean>` — `getTransport()` resolves (catch → false; close the transport).
  - `EmailService.sendHtmlEmail(to: string, subject: string, text: string, html: string): Promise<void>`.
  - `type Channel = 'sms' | 'email' | 'whatsapp'`.
  - `UpdateRequestContext = { variant: 'no_account' | 'with_account'; blocked: string | null; channels: Array<{ channel: Channel; available: boolean; reason: string | null }>; warnings: string[]; shortText: string; email: { subject: string; html: string } | null; whatsappUrl: string | null; lastRequest: { sentAt: string; channels: Channel[] } | null }`.
  - `MemberUpdateRequestService.context(memberId: number): Promise<UpdateRequestContext>`; `send(memberId: number, channels: Channel[], actor: AuditActor): Promise<{ results: Record<Channel, 'sent' | 'opened' | 'failed'>; tagged: boolean }>` (only the asked channels appear in `results`).
  - Repository: `record(memberId, channels: Channel[], sentBy: number, client)`, `lastRequest(memberId)` (latest `sent_at` with its channels, `GROUP BY sent_at`).

Rules (Romanian copy is exact):
- Member missing or `deleted` → `NotFoundError('Membrul nu există')`.
- `blocked`: no `secretary_member_id` or member missing → «Alegeți secretarul în Slujitori biserică → Semnatari documente, apoi trimiteți cererea.»; secretary without `phone_number` → «Secretarul ales nu are telefon în fișă. Completați-l, apoi trimiteți cererea.» `send` throws `ValidationError(blocked)`.
- Channels are listed only for contacts present: `sms` and `whatsapp` when `phone_number` has a `whatsappNumber`; `email` when the email is non-placeholder and matches `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`. `sms` unavailable when `!smsService.isReady()` with reason «SMS-ul nu este configurat (Setări → SMS).»; `email` unavailable when `!emailService.isConfigured()` with «Emailul nu este configurat (Setări → Email).»; `whatsapp` always available. No channel → `channels: []` (the dialog says «Fișa nu are nici telefon, nici email.»).
- `warnings`: no account and `contactClaimant` (over active, non-deleted members sharing the phone by `phoneDigitVariants`, and the email by `LOWER(BTRIM())`, with `has_account`) is not this member for every contact present → «Cu datele de contact din fișă, membrul nu își poate activa singur contul (de exemplu, telefonul este al unui părinte). Puteți trimite cererea, dar va avea nevoie de ajutor.»; account pending → «Contul membrului așteaptă aprobarea. Aprobați-l înainte, ca să poată intra în cont.»; account `is_active = false` → «Contul membrului este dezactivat. Activați-l înainte, ca să poată intra în cont.»
- Values: `prenume` = `first_name` or `full_name`; `nume` = `full_name`; links from `publicUrlConfig().frontendUrl` (`/claim-account` appended for `link_activare`); secretary name `first_name last_name`.
- `send`: refuse an empty list or a channel not available in `context` (`ValidationError('Canal indisponibil: …')`, SMS/Email/WhatsApp label); send SMS (`smsService.sendMessage`, false → failed) and email (`sendHtmlEmail`, throw → failed, logged without the address); then, if any channel is sent/opened, one `withAuditActor` transaction records those channels and puts the tag with the same client, so the history groups them into one entry. For that, `MemberTagService.addSystemTag(memberId, systemKey, actor, client?: PoolClient)` gains the optional `client`: given one, it assigns with it instead of opening its own `withAuditActor` (its existing test stays green).

- [ ] **Step 1: Write the failing pg tests** (mock `smsService`, `EmailService.prototype.isConfigured/sendHtmlEmail` with `vi.spyOn`): variant `no_account` vs `with_account` after inserting a `users` row; blocked without secretary, then with a secretary without phone; a placeholder email gives no email channel; SMS not ready → available false with the reason; a child sharing a registered parent's phone gets the claim warning; `send(['sms','whatsapp'])` with SMS failing → `{ sms: 'failed', whatsapp: 'opened' }`, one log row `whatsapp`, the member has the tag, `audit_log` has `update_request_sent` + `tag_added` in one `tx_id`; all channels failing → no row, no tag; `lastRequest` returns the newest group; the rendered short text contains the secretary's phone and the church name; `context` and `send` for a deleted member reject with `{ statusCode: 404, message: 'Membrul nu există' }`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS, then `REQUIRE_PG=1 npm test` and `npx tsc --noEmit` → green.
- [ ] **Step 5: Commit** `feat(update-requests): send the request by SMS, email or WhatsApp`.

### Task 5: Member routes

**Files:**
- Modify: `backend/src/routes/memberUpdateRequest.routes.ts`, `backend/src/controllers/MemberUpdateRequestController.ts`
- Test: `backend/src/routes/__tests__/memberUpdateRequest.routes.test.ts`

**Interfaces:**
- Produces: `GET /members/:id/update-request` (edit_members) → `{ success, data: UpdateRequestContext }`; `POST /members/:id/update-request` (edit_members), body `{ channels: Channel[] }` (`isArray({ min: 1, max: 3 })`, each `isIn(['sms','email','whatsapp'])`) → `{ success, message: 'Cererea a fost trimisă', data: send result }`; actor `{ userId: req.user!.id }`.

- [ ] **Step 1: Failing route tests:** `view_members` only → 403 on both; `edit_members` → 200; `channels: ['fax']` and `channels: []` → 400; `/members/3000000000/update-request` → 400.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(update-requests): routes for the member record`.

### Task 6: Settings page «Modele cerere actualizare date»

**Files:**
- Create: `frontend/src/lib/updateRequestApi.ts`, `frontend/src/lib/smsLength.ts` (+ `smsLength.test.ts`), `frontend/src/app/dashboard/settings/update-request-models/page.tsx`, `frontend/src/components/updateRequests/ShortTemplateEditor.tsx`
- Modify: `frontend/src/components/sidebar/menuConfig.ts` (item «Modele cerere actualizare date», icon `MessageSquareText`, permission `manage_members`, after «Modele adeverințe»), `frontend/src/types/index.ts` (types mirroring Tasks 3-4)

**Interfaces:**
- Produces: `updateRequestApi.{ templates, saveTemplate(key, {subject?, body}), resetTemplate(key), previewTemplate(key, {subject?, body}), context(memberId), send(memberId, channels) }`.
- Produces: `smsLength(text: string): { characters: number; segments: number }` — diacritics folded (`NFD`, combining marks removed, `ș`/`ş`→`s`, `ț`/`ţ`→`t`) before counting; ≤160 → 1 segment, else `ceil(n / 153)`; empty → 0 segments.

- [ ] **Step 1: Failing `node --test` for `smsLength`:** `'ă'.repeat(160)` → 1 segment; 161 chars → 2; 307 → 3; `''` → 0.
- [ ] **Step 2: Run** `cd frontend && npm test` → FAIL. **Step 3: Implement** `smsLength`. **Step 4: Run** → PASS.
- [ ] **Step 5: Build the page**, following `settings/certificate-models/page.tsx` (`ListPageHeader`, `usePreview`, `TemplateFieldsHint`, `secondaryButtonClass`): the four templates with titles «SMS și WhatsApp — membru fără cont activ», «SMS și WhatsApp — membru cu cont», «Email — membru fără cont activ», «Email — membru cu cont». Short ones: `ShortTemplateEditor` (textarea, field chips inserting `{key}` at the cursor, counter «{n} caractere · {s} SMS»). Email ones: subject input + `RichTextEditor` with `fields`. Each: preview, «Salvează», «Revino la textul inițial» (confirm), «Modificat de {nume} pe {data}».
- [ ] **Step 6: Check** `npx tsc --noEmit` and the page in the browser against a seeded throwaway database (as for tags): edit, preview, save, reset.
- [ ] **Step 7: Commit** `feat(update-requests): settings page for the request texts`.

### Task 7: Dialog on the member record, seed, changelog

**Files:**
- Create: `frontend/src/components/members/updateRequest/UpdateRequestDialog.tsx`, `frontend/src/components/members/updateRequest/UpdateRequestButton.tsx`, `backend/seeds/modules/memberUpdateRequests.ts`
- Modify: `frontend/src/app/dashboard/members/[id]/page.tsx` (button in the header, visible with `edit_members`), `backend/seeds/index.ts` (register after `memberTags`), `CHANGELOG.md`

**Interfaces:**
- Consumes: `updateRequestApi.context/send`, `UpdateRequestContext`.

- [ ] **Step 1: Button** «Cere actualizarea datelor» (icon `Send`), disabled with title «Fișa nu are nici telefon, nici email» when the member has neither `phone_number` nor `email`.
- [ ] **Step 2: Dialog:** loads `context`; shows `blocked` in red with no send button; the variant line («Membrul nu are cont activ: mesajul îl trimite să-și activeze contul.» / «Membrul are cont: mesajul îl trimite să intre în cont.»); `warnings` in amber; `lastRequest` («Ultima cerere: {dd.mm.yyyy}, pe SMS și WhatsApp.»); a checkbox per channel (labels «WhatsApp (de pe telefonul dumneavoastră)», «SMS», «Email»), unavailable ones disabled with their reason; the preview (short text in a `whitespace-pre-wrap` box, email subject + sanitized HTML from the server); «Trimite» / «Renunță». On «Trimite»: if WhatsApp is ticked, `window.open(whatsappUrl, '_blank', 'noopener')` first, synchronously; then `send`; then a summary («SMS: trimis», «Email: nu a putut fi trimis», «WhatsApp: deschis») and a refresh of the member's tags card (re-key or callback).
- [ ] **Step 3: Seed module:** three active members with a phone get one request each (sms; whatsapp; sms+email) through `MemberUpdateRequestService`'s repository and the tag, under the seed actor; log line with `rowCount`.
- [ ] **Step 4: CHANGELOG** under Unreleased: `- Data update requests: from a member's record, «Cere actualizarea datelor» sends the member a message by SMS or email, or opens WhatsApp on your phone, asking them to update their data on the site or to call the secretary. The texts are edited in Setări → Modele cerere actualizare date. Sending puts the tag "Necesită actualizare" on the member and shows in the history.`
- [ ] **Step 5: Verify:** backend `REQUIRE_PG=1 npm test` + tsc, frontend `npm test` + tsc, `node --test deploy/tests/*.test.mjs scripts/release/*.test.mjs`, scan-terms (0 matches), and in the browser on the seeded throwaway database: dialog for a member with account, without account, a child on a parent's phone, no secretary; WhatsApp link opens in a new tab when WhatsApp and SMS are ticked together (Review Focus 3, checked here since no unit test covers the click handler); history shows «… a trimis cererea de actualizare a datelor pe …».
- [ ] **Step 6: Commit** `feat(update-requests): request button and dialog on the member record`.
