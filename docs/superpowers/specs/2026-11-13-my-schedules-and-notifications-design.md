# My schedules, schedule notifications and notification preferences

Date: 2026-11-13

## Intent

People who serve (preaching, exhortation, singing) often find out late that they are scheduled. The church wants:

1. Each person to see, on their own member page, only the schedule entries they are part of, read-only.
2. Each person to be told (email / push / SMS, as they chose) when a schedule that involves them is published, and when a published schedule changes in a way that affects them, with **only their own dates** in the message.
3. Every member to choose which channels they want for any notification the app sends, not only schedules.

Separately, the pastoral agenda (`/dashboard/agenda`) is not used. It becomes a module that can be switched off in Settings, instead of being deleted, because the product is sold to many churches and some may use it.

The audience is all ages and often non-technical: big text, plain words, few choices on screen.

## Goals

- Agenda can be switched off like the other modules (menu entry, page and API disappear).
- A "Programările mele" card on the member dashboard: upcoming, published entries the user is in, for preaching/exhortation schedules and singing schedules.
- Notifications on publish, and on post-publish changes, to the affected people only.
- Channel preferences per account: Email, Push, SMS. Email and Push on by default for everyone; SMS off until the person turns it on.
- A one-time prompt (at registration for new accounts, at next login for existing accounts) where the person picks their channels, and is told where to change them later.

## Non-goals

- Per-category preferences (e.g. schedules by SMS, everything else by email). Can be layered on later.
- Retry queue for failed sends.
- Notifications for drafts. Drafts are regenerated often; only published schedules notify.
- Notifying members without an account. They are not in scope (no account means no preferences, no card).
- Members editing or swapping their own slots. The card is view-only.

## Anti-goals

- A message that shows someone else's dates, or names other people in it.
- Sending the same SMS twice for one change (SMS costs credit).
- A preferences screen that looks like a table of checkboxes.
- Notifying everyone on a schedule when one slot changes.

## Approaches considered

- **A. One set of channel choices for all notifications (chosen).** Three flags on the account plus "answered the prompt at"; one sender that checks the flags; a small log of sent schedule notifications to avoid duplicates. Simplest for the people using it.
- B. Choices per notification type. More flexible, but the profile becomes a grid and the first-login prompt gets long. Possible later on top of A.
- C. A with an outbox and automatic retries. More robust, too much for a few dozen messages a month.

## Delivery: three separate PRs, in this order

### 1. Agenda as a module

- Add `agenda` to `MODULE_KEYS` with route prefix `/agenda` (`backend/src/modules/modules.ts`).
- Menu entry in `frontend/src/components/sidebar/menuConfig.ts` gets `module: 'agenda'`.
- Agenda reminders (`agendaReminders.ts`) and agenda notifications must not run when the module is off.
- Settings → modules list shows "Agenda" with the same switch as the others. Nothing is deleted; data stays.

### 2. "Programările mele" card

- New endpoint `GET /me/schedules` (any logged-in user with a linked member; no extra permission), returning only the caller's own upcoming entries (from today) of **published** schedules:
  - preaching/exhortation: `schedule_slots` where `member_id` = the caller's member;
  - singing: slots of `singing_group_slots` whose group contains the member (`singing_group_members`), minus slots where the member is replaced (`singing_group_slot_overrides.original_member_id`), plus slots where the member is a replacement or an extra (`singing_group_slot_extras`). Respect `service_restriction` the same way the generator and PDF export do.
- Each entry: date, service label (Dimineața/Seara…), what they do ("Predică", "Îndemn", "Cântări – trupa X").
- The endpoint respects modules: skip the schedules part when `schedules` is off, the singing part when `songs` is off. It must not be blocked as a whole by `requireModule`.
- Frontend: a card on `/dashboard/page.tsx`, shown only when the list is not empty. Sorted by date, grouped by month, big readable rows, no actions.

### 3. Notifications and preferences

**Data (new migration):** on `users`: `notify_email BOOLEAN NOT NULL DEFAULT true`, `notify_push BOOLEAN NOT NULL DEFAULT true`, `notify_sms BOOLEAN NOT NULL DEFAULT false`, `notification_prompt_answered_at TIMESTAMPTZ NULL`. Existing users get the defaults. A table `schedule_notification_log` (schedule kind, schedule id, member id, change kind, content hash, sent_at) used to skip a send identical to one already made.

**Sender:** one module (e.g. `services/memberNotifier.ts`) with `notifyMembers(Map<memberId, {subject, text, url}>)`: looks up the member's account and flags, sends email via `EmailService`, push via `PushService.sendToMembers`, SMS via `smsService.sendMessage` to the member's phone. Runs in the background; a failed send never fails the action. Members without an account are skipped. The existing push in `pushNotifications.schedulePublished` moves to this sender.

**Triggers:**

- Publish of a preaching/exhortation schedule (exists today, push only) and of a singing schedule (new): each involved person gets one message with all their dates in that schedule.
- After publish, only the affected people are told:
  - preaching slot reassigned (`PUT` slot): the removed person ("Nu mai sunteți programat …") and the added person (their new date);
  - singing slot group changed: members leaving and joining that date, net of overrides/extras;
  - override created/deleted, extra added/removed: the people that change touches;
  - published schedule deleted: everyone who still had a future date in it.
  - Group roster changes (member added/removed from a singing group) also notify that person about their future dates in published schedules. *(Builder's call, flagged.)*
- Only future dates are mentioned.

**Message content:** only the recipient's own dates, no other names. SMS is one short message per person per publish (e.g. "Programare Predică/Îndemn: 3 date. Prima: duminică 7 dec., Dimineața. Detalii în aplicație."), email lists all dates, push shows up to 3 lines like today. Every email ends with a line saying where to change notification settings.

**Preferences UI:**

- Profile → new "Notificări" section (next to the existing push section `PushNotificationsSection`): three big switches, Email / Notificări pe telefon / SMS, plus "Nu vreau să fiu anunțat" which turns all off. The push switch also handles subscribing this device.
- One-time prompt: shown after login in the dashboard layout when `notification_prompt_answered_at` is null (covers new registrations and existing accounts). Email and push pre-checked, SMS unchecked. Saving or "Nu acum" sets the timestamp. The text ends with: "Puteți schimba oricând din Profilul Meu → Notificări."
- Members need a phone number on file for SMS; when it is missing, the SMS switch says so.

## Decided by the church after the builder check

- **Which sends follow the preferences:** schedule notifications, agenda notifications/reminders, future announcement-type notifications, and the admin bulk email from Comunicare (it skips members whose account has `notify_email = false`; members without an account still get it as today). Always sent regardless of preferences: account emails (password reset, account claim, registration, welcome, password changed) and messages about a person's own requests (certificate ready, baptism request confirmation, verification codes). Staff push about new requests (`certificateRequested`, `baptismRequested`) follows `notify_push`.
- **Post-publish changes go by SMS too, grouped:** email and push go out at once per change; SMS for changes waits a few minutes (about 5) per member and sends one message covering everything that changed for that person in that window. An in-memory timer is enough (a restart may lose a pending SMS; email/push already went out). Publish SMS goes at once.

## Calls made after the builder check (author's calls, open to correction)

- **Regenerating a published schedule is blocked** (both kinds): unpublish first. Unpublishing sends nothing; the dates leave the cards.
- **Republishing notifies only differences.** The log keeps one row per (schedule kind, schedule id, member, date, service, role); a publish sends only dates not already sent, plus "removed" for sent dates that are gone. This also covers the duplicate check.
- **Email goes to the account address** (`users.email`), since preferences live on the account.
- **The one-time prompt is shown only to accounts linked to a member.** Staff accounts without a member never see it.
- **The push switch is per account:** turning it off stops sends to all the person's devices but does not delete device subscriptions; turning it on subscribes the current device if it is not yet.

## Constraints

- Code in English, UI text in Romanian. Files under ~300–400 lines.
- Repository → Service → Controller, raw SQL with `pg`. New migration numbered after `085`.
- Authorization: `/me/schedules` and the preferences endpoints use only the caller's own user/member id; never take a member id from the request.
- Each PR adds a CHANGELOG line under `## [Unreleased]`.
- No real names in seeds/tests.

## Left to the builder

- Exact wording of messages (plain Romanian, short).
- Whether the duplicate check uses a hash or a per-(schedule, member, date) record.
- Card layout details, within the public-pages style (big text, lists).
