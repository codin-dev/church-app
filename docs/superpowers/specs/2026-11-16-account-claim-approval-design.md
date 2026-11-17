# Account claim approval — design

## Intent

Today a member activates their account (`/claim-account`) by confirming a code sent to the phone or email in
their member file, and the account works at once. A member file can hold an **old** phone number or email that
now belongs to someone else: that person gets the code and enters the member's account (their data, everything
a member sees). The fix: an activation only creates a **pending** account; it can log in only after the
secretary, an admin or the pastor approves it from a list. The approver checks with the person directly before
approving.

## Goals

- Every activation (phone **and** email) creates a pending account that cannot log in.
- A new list, **«Cereri de activare»**, for the people with the new approval permission, with **Aprobă** /
  **Respinge** on each request.
- Approvers get a push notification when a new request arrives.
- After approval the person logs in with the password they chose at activation; nothing else to do.

## Non-goals

- No change to accounts already activated before this release: they stay approved.
- No automatic check of who owns the number; the approver checks personally.
- Accounts created by an admin from the dashboard are not affected (they are approved by being created there).

## Approaches

- **A. Create the account on claim, blocked until approved (chosen).** Small change: login and token refresh
  already refuse inactive accounts. The person picks the password once and logs in after approval.
- B. A separate request table, the account is created on approval. Duplicates the account-creation logic, and
  the login could be taken by another account between request and approval.
- C. After approval, send a link to set the password. Strictest, but one more step for older people, and
  phone-only members would need an SMS link.

The user picked A.

## Design

### Data

- Migration: `users.approval_status VARCHAR(10) NOT NULL DEFAULT 'approved'` with
  `CHECK (approval_status IN ('pending', 'approved'))`; existing rows become `approved`.
  Plus `users.claim_channel` (`'email' | 'phone'`, NULL for non-claim accounts), `users.claim_contact`
  (the verified contact) and `users.claim_requested_at TIMESTAMPTZ` — what the list shows.
- New permission `approve_account_claims`, granted by the migration to `admin`, `secretary` and `pastor`.
  Added to `access/zones.ts` as its own zone: `account_claims`, group `secretariat`, label
  «Cereri de activare cont», `levels: { full: ['approve_account_claims'] }`.
- Seeder: the local dev seed gets one pending claim (invented member) so the list is not empty locally.

### Claim (`AccountClaimService.createAccountFromVerifiedContact`)

- Inserts the user with `is_active = false`, `approval_status = 'pending'` and the claim columns.
- Does **not** assign roles yet and does **not** write a chosen email into the member file yet: both move to
  approval. The chosen email stays on the user row.
- Does **not** send the welcome email yet.
- Triggers `pushNotifications.accountClaimRequested()` (same pattern as `baptismRequested`: generic text, no
  name, cooldown, `sendToPermission('approve_account_claims')`, url `/dashboard/account-claims`).
- The claim page ends on: «Cererea de activare a fost trimisă. Vei putea intra în cont după ce secretarul
  bisericii o aprobă.»
- A second claim for a member whose account is pending is refused with: «Există deja o cerere de activare
  pentru acest cont. Așteaptă aprobarea secretarului bisericii.» (the existing "has account" check already
  finds the row; only the message differs).

### Login and other entry points

- `AuthService.login`: after the password check (keeps not revealing account state to strangers), a pending
  account gets «Contul tău așteaptă aprobarea secretarului bisericii.» instead of the generic inactive message.
- Refresh already refuses inactive accounts. Password reset only changes the password and ends sessions; it
  issues none, so a pending account stays blocked after a reset (a test pins this).
- The access page's **reactivate** button (`AccessUserService.reactivate`) refuses a pending account with
  «Contul așteaptă aprobarea. Aprobă-l din «Cereri de activare».», so nobody bypasses the list.

### Privacy (decided)

- Public visitors still learn nothing: the code-sending answer is the same for members and non-members.
- Messages about the account («deja activat», «există deja o cerere») appear only after the code is entered.
- The claim page keeps showing the member's name after the code («Activezi contul pentru: …»). Someone holding
  an old number sees it; the user judged this a rare case and kept the name.

### The list (`/dashboard/account-claims`)

Backend routes behind `authenticate` + `authorize('approve_account_claims')`:

- `GET /api/account-claims` — pending requests: member name and link to the member record, channel and contact
  used, the other contacts in the member file (to compare), request date.
- `POST /api/account-claims/:userId/approve` — in one transaction: `is_active = true`,
  `approval_status = 'approved'`, assign roles (`assignClaimRoles` with the member's `church_position`), write
  the chosen email into the member file under the same rule as today, audit actor = the approver. Then the
  welcome email if the login is a real email.
- `POST /api/account-claims/:userId/reject` — deletes the pending user row (only if still pending). Nothing is
  sent to the claimant: the contact may belong to a stranger.

Frontend: a page modelled on `/dashboard/registrations`, a dashboard menu entry visible with the permission,
a confirmation before reject. Big, plain text (see public audience rules for the claim page message).

### Tests

- Claim creates a pending, role-less account; login with the right password gives the pending message; refresh
  and password reset refuse it.
- Approve activates, assigns roles, writes the email; reject deletes; both refuse a non-pending user and a user
  without the permission.
- Second claim while pending gets the pending message.
- Push is sent to the permission on a new claim.

## Left to the builder

- Exact zone for the new permission in `access/zones.ts` and the menu placement.
- Whether a dashboard badge shows the pending count (nice to have).
- CHANGELOG line under `## [Unreleased]`.
