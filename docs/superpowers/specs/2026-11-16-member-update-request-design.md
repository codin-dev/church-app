# Member data update request — design

## Intent

Many member records in the registry are incomplete or out of date (missing fields, but also changed names,
addresses, phone numbers). The secretary wants to ask a member, from the member's record, to update their data,
with one click, on the channels the member has: WhatsApp, SMS or email.

The message tells the member they can:

- update the data themselves on the site: activate their account first (`/claim-account`) if they have no active
  account, or log in and edit **Profil** if they do;
- or call the secretary (name and phone in the message) to get a paper update form in person.

## Goals

- A **«Cere actualizarea datelor»** action on the member record (`/dashboard/members/[id]`).
- SMS and email go out automatically from the app, through the SMS provider and email settings already configured.
- WhatsApp opens on the secretary's own device (click-to-chat link with the text filled in); the secretary presses
  send. It goes out from the secretary's own WhatsApp number.
- The texts are **templates edited in the app**, like the certificate templates: four of them, each with a
  restorable default.
- Sending puts the tag «Necesită actualizare» on the member; the secretary removes it after checking the data.

## Non-goals

- The message does **not** say which data is missing: the change can be anything (name, address, phone…).
- No WhatsApp Business Platform (Meta Cloud API) integration. The church has no business number yet. Possible
  later as a separate feature.
- No bulk sending to many members at once (possible later).
- No tracking of whether the member actually updated anything: the secretary checks and clears the request by hand.
- Member tags themselves are a separate feature (built before this one); this one only puts the built-in tag.

## Anti-goals

- Nothing in the repo names a real church, person, town or domain. The link comes from the installation's public URL
  (`publicUrlConfig()`), the secretary's name and phone from the settings, the church name from the settings.
- The default texts address the member with «dumneavoastră» and need no gender variants.

## Approaches considered

- **A. Four whole templates (chosen).** SMS/WhatsApp × {no active account, active account}, email × {no active
  account, active account}. Each reads exactly as the member receives it. Cost: a shared sentence is edited in two
  places. Chosen because it is the easiest to understand for whoever edits it, in every church.
- **B. Two templates plus a `{pas_cont}` field** filled with one of two editable sentences. No repetition, but the
  template no longer reads as the final message. Rejected.
- How WhatsApp goes out: **click-to-chat link on the secretary's device (chosen)** vs. Meta Cloud API (needs a
  verified business account, a dedicated number, pre-approved templates, per-message cost, per-church setup).

## Design

### Templates

New table `member_update_request_templates`, following `certificate_request_templates` (migration 069):

| column | |
|---|---|
| `key` PK | `short_no_account`, `short_with_account`, `email_no_account`, `email_with_account` |
| `subject`, `default_subject` | email only (NULL for the short ones) |
| `body`, `default_body` | short: plain text; email: HTML (same sanitizer as certificates) |
| `updated_by`, `updated_at` | as in 069 |

"Short" templates serve both SMS and WhatsApp (same text).

Fields available in every template (the names shown to the editor, as in certificates):
`{prenume}`, `{nume}` (full name), `{biserica}`, `{link_site}`, `{link_activare}` (`<site>/claim-account`),
`{secretar_nume}`, `{secretar_telefon}`.

Default texts (Romanian, shipped in the migration):

- `short_no_account`:
  > Pace, {prenume}! Datele dumneavoastră din registrul bisericii sunt incomplete și am avea nevoie de ajutorul
  > dumneavoastră să le actualizăm.
  > Le puteți completa direct pe site: activați-vă contul aici {link_activare}, apoi completați datele la Profil.
  > Dacă preferați o fișă pe hârtie, sunați-mă la {secretar_telefon} și v-o dau personal.
  > Mulțumesc! {secretar_nume}, secretar {biserica}
- `short_with_account`: the same, with the second sentence
  > Le puteți completa direct pe site: intrați în cont pe {link_site} și completați datele la Profil.
- `email_no_account` / `email_with_account`: subject «Actualizarea datelor din registrul bisericii», the same
  content in HTML, with the link as a button-like link («Activează contul» / «Intră în cont»), signed with the
  secretary's name and phone.

### Settings page

Settings → **«Modele cerere actualizare date»**, next to «Modele adeverințe». Same pattern as the certificate models
page: list of the four templates, field chips under the editor, preview with sample values, «Revino la textul
inițial», last edited by/at.

- Short templates: plain textarea with a character and SMS-segment counter (diacritics count as plain letters: the
  SMSO provider strips them).
- Email templates: the existing `RichTextEditor` plus a subject line.

### Sending, from the member record

The button opens a small dialog that:

- shows the variant that will be used: «are cont activ» or «nu are cont activ» (active `users` row for the member);
- lists only the channels the member can receive on: WhatsApp and SMS if the member has a phone number, email if
  the member has an email. A channel that is not configured (no active SMS provider, no email settings) is shown
  disabled with the reason;
- shows a preview of the rendered text;
- lets the secretary tick one or more channels and send.

Behaviour per channel:

- **SMS**: backend renders the short template and calls `smsService.sendMessage`.
- **Email**: backend renders the email template and sends it through `EmailService`.
- **WhatsApp**: backend returns the rendered short text; the frontend opens
  `https://wa.me/<digits>?text=<encoded text>` (digits in international form, `40…`, via `phoneDigitVariants`).
  Recorded as opened, since the app cannot know if it was sent.

Each channel is recorded in a new table `member_update_requests` (`id`, `member_id`, `channel`
(`sms`|`email`|`whatsapp`), `sent_by` user, `sent_at`).

### The open request on the member

Depends on **member tags** (`2026-11-16-member-tags-design.md`), built first.

- Sending on any channel puts the built-in tag **«Necesită actualizare»** on the member (if not already there).
  The tag shows no date. Tags are filterable in the members list and the export, so the request needs no column of
  its own.
- The dates live in the member's history: each request adds an entry «Cerere de actualizare trimisă pe SMS, email»,
  and putting or removing the tag is recorded too. The record shows no separate «last request» line.
- The secretary removes the tag by hand after checking the data; nothing removes it automatically (not even the
  member editing their Profil).

### Blocking and warnings

- No secretary set in Settings, or the secretary has no phone number → the action is refused with a message pointing
  to the setting.
- The member has neither phone nor email → the button is disabled with the reason.
- The member has no active account and their contact cannot be used by them to activate one (`contactClaimant` is
  not this member: e.g. a child listed with a parent's phone) → a warning in the dialog; sending is still allowed.

### Access

- Sending: `edit_members`.
- Editing the templates: `manage_members` (my call; same zone, edit level).

### Repo obligations

- Migration `088_member_update_requests.sql` (after the tags migration 087) (both tables, default templates).
- Seeder in `backend/seeds/` for `member_update_requests` (or `INTENTIONALLY_EMPTY` with a reason); the templates
  are seeded by the migration.
- One line under `## [Unreleased]` in `CHANGELOG.md`.
- Tests: template rendering, variant choice, channel availability, routes' authorization, the wa.me link builder.

## Left to the builder

- Exact component split and file names (files under ~300-400 lines).
- Rate limiting or a "sent recently" confirmation if the same member gets another request within a few days.
- Preview sample values.
