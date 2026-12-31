# Notification settings and delivery

Open **Setări generale → Notificări** with the `manage_settings` permission.
The same permission protects GET and PUT on `/api/v1/settings/approval-alerts`.
GET on `/api/v1/settings/notification-queue` requires the same permission and returns aggregate counts.
The server owns the event catalog, permissions and destinations. It stores channel choices and
plain-text templates in one internal church setting, excluded from general settings responses.

## Who receives a message

- **Responsabili** includes all active, approved administrators and accounts holding the event's
  approval permission. The role name alone does not grant approval to a secretary or pastor.
  Events are new account claims, membership registrations, certificate requests, baptism
  requests and, optionally, newly created meeting minute drafts.
- **Solicitant** has separate settings for receipt, approval and rejection. A certificate submitted
  from an account goes to the submitting account. Public certificates use the verified contact
  and include the request number. Account claims use the verified channel. On approval, a real
  login email also receives the welcome message if the claim used a phone.
- Public membership and baptism forms use the supplied email and phone. They do not prove
  ownership. Receipt confirmations are limited per form and destination for one day.
  Keep messages generic. The default templates omit names, private reasons and document contents.
- Account delivery respects **Profilul meu** preferences. Push needs a subscribed device.
  SMS to accounts needs a valid phone on an active member record. Public forms do not support push.
  Configure email and SMS providers before enabling delivery. A phone-only applicant cannot
  receive an email. Enable SMS for the relevant stages to cover these requests.

## Defaults and delivery

Approvers start with email and push enabled except for meeting minutes. Applicant email is on,
push is on for account-based certificates and paid SMS starts off except for decisions on public
certificates submitted by verified phone. Review provider costs before enabling more SMS.

With grouping on, the first staff notification goes out immediately. The next requests of the
same type in that minute produce one additional alert with a count. Disable grouping for individual
alerts. Applicant messages are independent.

## Other events and templates

- **Programări** covers schedule changes. The worker combines changes for schedule SMS over
  five minutes so that reversing a change can cancel a pending message.
- **Agendă** targets eligible accounts with `view_agenda`, excluding the person who made the
  change. Push is the default channel.
- **Autentificare** includes codes, password resets and account notifications. Successful
  password and passkey login alerts start disabled. Security messages keep their required
  channels. The editor and server validate required placeholders such as codes and links.
- **Alte mesaje** includes broadcast templates and links to the dedicated member update
  invitation editor. WhatsApp opens on the sender's device. Email and push diagnostics run
  synchronously so the operator gets immediate feedback.

Existing approval choices survive upgrades. New rules use their defaults until edited.
Review the preview for each channel before saving. For asynchronous bulk sends, the legacy
`sent` count reports acceptance into the queue. It does not confirm provider delivery.

## Operating the queue

Apply migration `100_notification_queue.sql` before starting the updated backend. Keep the existing
`EMAIL_SETTINGS_ENCRYPTION_KEY` stable across restarts and backend replicas. Changing the key
while encrypted jobs are pending prevents the worker from reading them.

Each backend starts three polling loops. PostgreSQL row locks and three-minute leases allow
workers to recover abandoned jobs. Grouping windows persist across restarts. The worker checks
eligibility again before sending. Verification jobs reference the challenge and derive the code
at delivery time. Used, expired or exhausted challenges are skipped.

A job gets up to five attempts, with delays of 10 seconds, one minute, five minutes and
30 minutes. Ordinary jobs expire after 24 hours. Verification codes expire after ten minutes
and can reach their limit sooner. Successful jobs are removed. Failed jobs retain only
metadata for seven days.

Persistence begins at enqueue. Most business events enqueue after the original transaction,
so a failure between the two can leave a request without an alert. Check the request lists
as the source of truth. A crash after provider acceptance and before queue acknowledgement
can result in a duplicate delivery.
