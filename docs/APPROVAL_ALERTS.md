# Approval alerts

Open **Setări generale → Notificări de aprobare** with the `manage_settings` permission.
The same permission protects GET and PUT on `/api/v1/settings/approval-alerts`.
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
alerts. Applicant messages are independent. Delivery runs in the background without a persistent
queue or automatic retries. Restarting a process can discard pending messages. The request lists
remain the authoritative record.

These rules cover approval workflows. Verification codes, password resets, schedules, agenda
changes and manually initiated member update invitations use their existing delivery mechanisms.
