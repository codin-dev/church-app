# Changelog

Every PR to `dev` that changes the app adds its line under `## [Unreleased]` (a check on the PR asks for it; the `no-changelog` label skips it).
Actions → Release 1: prepare (dev) turns that section into `## [X.Y.Z] - date`. Every published version has such a section with at least one line:
`scripts/release/release.sh` refuses a version without one.

Published images are linux/amd64, and linux/arm64 where the separate Arm release has been run for that version. A server whose version has no arm64 image installs and updates with `--from-source`.

## [Unreleased]

## [1.10.3] - 2027-01-02

- Members can view their published assignments and select unavailable days or ranges directly in a personal calendar, with a conflict preview before saving.
- Members can declare unavailable dates once for both singing and preaching schedules. Designated coordinators receive alerts for conflicts with existing assignments.

## [1.10.2] - 2027-01-02

- Dashboard cards open the corresponding member or pending-request lists with the matching filters already selected; personal profile and certificate cards are clickable across their entire surface.
- Choose which singers are eligible for each new or regenerated schedule from the existing setup form.

## [1.10.1] - 2027-01-01

- Manage singers from the singing schedules page instead of the sidebar. Regenerate a singing draft with different settings as often as needed and preview changes before replacing it.
- Keep vocal parts private to singing managers in the app. Member schedules and notifications use generic vocal labels. PDF and image exports list singers alphabetically and name the accompanist separately.

- Fix singer search, show the original team settings and balance male and female participation per service when availability and rotation allow.

## [1.10.0] - 2027-01-01

- Allow more time to download the Romanian address data when building from source over a slow connection.
- Remove existing singing schedules before upgrading. Singer profiles are preserved. Singing leaders can preview, balance and edit individual teams by service, with per-role counts, availability checks and automatic cover for the primary accompanist.

## [1.9.3] - 2027-01-01

- Updated backend and frontend dependencies to address security advisories, added validation of sign-in request host headers, and updated the Python image used to build the offline address index.

## [1.9.2] - 2026-12-31

- Configure push, email and SMS templates for requests, schedules, agenda, sign-in and announcements in Settings. Requests and notifications now save together. Confirmed failures retry automatically. Check uncertain deliveries in Settings before resending. Stop old workers and apply migrations 100 and 101 before starting the new backend. Updated js-yaml and ws to address security advisories.

## [1.9.1] - 2026-12-24

- Tell users whether a password reset link is invalid, expired or already used, and let them reveal either password field to check what they typed. Updated Axios to fix security advisories.

## [1.9.0] - 2026-12-19

- Show the church address on the public homepage and let administrators publish or hide a confirmed building pin with directions.

- Compare address sources in Address Quality and optionally use TomTom and Geoapify when offline geocoding lacks a street-number match.

- Prepare the offline Romanian address index separately from the Docker image build so image scans can run when Geofabrik is unavailable.
- Added an interactive church timeline for membership changes and register events, with annual totals, month playback, type filters, links to permitted records, and separate views for coverage gaps and undated entries.

- Find nearby members and measure straight-line distances from a manually confirmed church location, up to 50 km.

- Added a community density layer with address details on selection and combined age, gender, membership type, locality and tag filters.

- Search the community map by member name and open a member’s current address directly from their record.

- Added a live community map with separate permissions for area counts and precise pins, household grouping, offline geocoding for Romania without an API key, and manual address correction. Map backgrounds load from OpenStreetMap.

## [1.8.1] - 2026-12-18

- Publishes the searchable sidebar, clearer wizard selections, and mobile list improvements for both Intel/AMD and ARM after the 1.8.0 image upload was interrupted.

## [1.8.0] - 2026-12-18

- Added searchable, permission-aware navigation with clearer active sections, a sticky desktop sidebar and an accessible mobile drawer.
- Made wizard selections clearer in both themes, adapted project, report and document lists for phones, and added retry options for failed list loads.

## [1.7.1] - 2026-12-18

- Moved member and certificate filters to POST bodies, tightened document upload checks and protected sign-in redirects and logs. Update custom API clients that send personal filters in URLs.
- Updated BusyBox packages in both production Docker images to fix CVE-2026-124747.
- Hardened songs hub connections and input validation, kept member CSV imports off disk and removed administrator credentials from setup logs.

## [1.7.0] - 2026-12-17

- Unified dialogs and notifications across the app, with mobile sheets, full-screen forms and a choice of light, dark or system appearance.

## [1.6.0] - 2026-12-13

- Security: the library the backend uses to read Excel files (unzipper, through exceljs) is updated to a fixed version (GHSA-2756-j7rr-9464, a file could be written outside its folder when unpacking an archive), and minimatch to 11.0.10 or later (GHSA-3924-r96c-gp9w). Nothing to do besides updating.
- Member record on phones: long e-mail addresses, names and other values now wrap inside their card. Tapping an e-mail or phone number opens a short menu to write, call, text or copy it, on the member record and wherever else contact details are listed (member list, servants, families, committees, registrations, baptism and certificate requests, diagnostics).
- The app now has a license: PolyForm Noncommercial 1.0.0, with an added permission for churches and for whoever they pay to install or maintain their own server (see `LICENSE`). Selling the app or offering it as a hosted service is not allowed.

## [1.5.3] - 2026-12-03

- A member's record is reorganised: the status, membership and account sit in a „Situație” card with their action next to each, the rarer actions are in one „⋮” menu, and the record has tabs (Profil, Familie, Documente, Adeverințe, Istoric). Changing a member's status is now a three-step dialog: choose what happened, give the date it happened (it can be in the past, and the yearly report counts it in that year), then see what it does to the account and, on a transfer, choose who of the family moves too. Every status change is kept in a history on the record. On a family's page, a member who left stays in the family but is shown greyed and struck through, with the status and date.

## [1.5.2] - 2026-12-03

- In Settings, the card „Despre aplicație” has a button „Verifică dacă există o versiune nouă”: administrators and secretaries can check for a new version right away instead of waiting for the twice-a-day check. A new version opens the notice at once.

## [1.5.1] - 2026-12-03

- Administrators and secretaries see when a new version is available and, after an update, what changed in every version since the previous one. The server checks a public file on GitHub twice a day; set `UPDATE_FEED_URL` to an empty value to turn this off (servers installed with install.sh).
- A family can be deleted from the families list even when it still has people in it (for example one parent with one child, which could not be removed before). The people are kept in the app, only without a family.

## [1.5.0] - 2026-12-02

- Adding a person starts by choosing a dependent (only name, birth date and gender, optionally a phone, an email or the family they are a child of) or a registered member (in short steps with a final check). On a member's page each card has a "Modifică" button that edits just that part, and "Editează pas cu pas" edits everything in steps.
- Family pages and the member import preview show a member's age in full years, instead of counting the new year before the birthday (e.g. 15 instead of 14).
- A family can record the name of the head's spouse who is not a church member: when adding the family (filled in from the head's member record, or the spouse picked from the members list when that name matches one), and on the family page, where it can be shown, edited or removed.
- Maintenance: backend and frontend libraries updated to their latest minor and patch versions (AI SDK, editor, PDF/Word export, email, login, rate limiting); `npm audit` reports no vulnerabilities. Nothing changes for users.

## [1.4.1] - 2026-11-23

- An administrator can give the first leading position (e.g. Pastor) and pick the main pastor even when the Pastor role was assigned from Utilizatori first, instead of the leading types being missing from "Slujitori".
- "Profilul meu" shows "Membru din" with the membership date, or the date the account was created on the site when that is empty, instead of 1 January 1970.

## [0.4.0] - 2026-11-19

- Songs now live in the songs hub and "Cântări" opens it. This update permanently deletes the old songs, song categories and service playlists (migration 090): before updating, back up the database, update the songs hub, connect it and move your songs into it, then check them there.

## [0.3.0] - 2026-11-17

- With SMSO, "Cere actualizarea datelor" sends its SMS again (it failed with "SMS: nu a putut fi trimis"); the SMS for certificate requests and schedule notifications works again too.
- The dashboard shows how many account activations wait for approval ("Cereri Activare", a link to the list), and lists them under "Activitate Recentă"; the rows there now open their list.
- Groundwork for the central songs library: an install can log its people in to it. Hidden and off unless `SONGS_HUB=on` is set; turning it off again stops the songs library logins too, even with a hub connected.

## [0.2.7] - 2026-11-17

- An account activated online now waits for approval before it can log in: the secretary, the pastor and admins get a notification and approve or reject it on the new "Cereri de activare" page, so an old phone number or email in a member file no longer opens that member's account to someone else.
- Editing an event (for example a baptism) no longer fails with "Eroare la salvarea evenimentului" when the date fields of the other event types are empty.
- Member tags: put any number of tags on a member from the record or from the members list (row menu), filter the members list and the export by tags (the export gets an "Etichete" column), rename or delete them in Setări → Etichete membri. Tag changes appear in the member's history. Members never see their tags. The tag "Necesită actualizare" ships with the app and cannot be deleted.
- Data update requests: from a member's record, "Cere actualizarea datelor" sends the member a message by SMS or email, or opens WhatsApp on your phone, asking them to update their data on the site or to call the secretary for a paper form. The texts are edited in Setări → Modele cerere actualizare date. Sending puts the tag "Necesită actualizare" on the member and shows in the history. The secretary is the one picked in Slujitori biserică → Semnatari documente and needs a phone number in their record.

## [0.2.6] - 2026-11-14

- The "Programările mele" card on the home page now also shows to people who served at least once before, with a short message when nothing is coming up, and an "Anterioare" section (closed at first) with the person's dates of the last 3 months.

## [0.2.5] - 2026-11-14

- Members now see on their home page a "Programările mele" card with their own upcoming dates in published preaching, exhortation and singing schedules (read-only). Staff who serve see it too.
- Members choose how they hear from the app (email, phone notifications, SMS, or nothing): once, the next time they log in, and any time in Profilul Meu → Notificări. Email and phone notifications start on, SMS starts off. People in a published preaching, exhortation or singing schedule are now told their own dates when it is published and when a change affects them; SMS for changes are grouped over about 5 minutes into one message. A published schedule can no longer be regenerated without moving it back to draft. Bulk email and bulk push from Comunicare skip members who turned that channel off.

## [0.2.4] - 2026-11-13

- The agenda can now be switched off in Settings → Modules, like the other modules; its events are kept and come back when it is switched on again. While it is off, reminders are not sent and the phone calendar link stops updating.
- Security: the backend uses newer versions of three libraries it pulls in indirectly (`glob`, `minimatch`, `uuid`), which closes the open dependency advisories; `npm audit` reports none. Nothing changes for users.
- Security: the CSV exports (members, families, the full member export, inventory, songs) no longer let text a member typed, such as an address starting with `=`, open as a formula in Excel or LibreOffice; such a cell now starts with `'` and shows as text. Quotes inside a value no longer break the inventory and songs CSV. Phone numbers and plain numbers are unchanged.

## [0.2.3] - 2026-11-13

- Security: the SMS provider's key (Twilio, SMSO) and the AI assistant's key are now stored encrypted, with the same key as the email password (`EMAIL_SETTINGS_ENCRYPTION_KEY`, already in the recovery kit). Keys saved by an earlier version are encrypted at the first start after the update; nothing to do. If that encryption key is ever lost, enter the SMS and AI keys again in Settings.
- Security: changing your password signs you out on every other device (the one you changed it on stays signed in), and resetting a forgotten password signs out everywhere. Signing out now ends the session on the server too. Several people signing in with a passkey at the same time no longer break each other's sign-in.
- Security: the public baptism and membership forms accept a few requests an hour from one network and refuse overly long fields, and their confirmation email goes to an address at most once a day. The general request limit is no longer skipped by a made-up `Authorization` header. „Revendică contul” sends its code only to an email or phone number of an active member; the page now says so. Signing in gives the same message for an unknown login and a wrong password, and „Am uitat parola” answers at once whether or not the address has an account.
- Security: a member's documents (even their names and categories) and certificates are shown only to that member and to whoever manages documents or certificates, and a member can request a certificate only for themselves. "Familia mea" no longer sends the church's internal notes on relatives. Report files with members' data (member and family lists, birthdays, growth, the full export) need the "Rapoarte și export" access at its full level (`export_data`); with the view level only the statistics are shown. Generated report files are deleted from the server once sent.
- Security: changing a member's status no longer blocks an account with the administrator, pastor or senior pastor role unless an administrator makes the change, never blocks the last administrator or one's own account, and when the member is active again it reactivates only the accounts that the status change blocked, not those an administrator deactivated. Merging members (Diagnostics → duplicates) can be done only by an administrator, takes only real duplicates (same name and birth date), and refuses to remove the church leader's record.
- Security: a song's chords are always shown as text, on screen and in the song PDF, so markup typed into a chord can no longer run in the browser of whoever opens the song. After signing in, the app only goes back to a page of the app itself, never to another site. Every page now sends security headers that stop it from being shown inside another site.
- Security: the old public `POST /api/v1/auth/register` endpoint is gone. It let anyone create an account tied to any member and read that member's details. Members get an account through „Revendică contul” (verified phone or email) or from an administrator, as before; nothing changes for them.
- Security: the members list, the songs list and editing an inventory item no longer let a signed-in user run their own database queries. Password reset and invitation links are now stored only as a hash; links already sent keep working after the update.
- The Coolify guide names the buttons Coolify v4.7.5 really shows: an update is „Pull latest and restart” (there is no „Redeploy”), a variable is changed in its own window with „Update Variable”, and „Back Up Now” is in the window that opens from the backup's row.

## [0.2.2] - 2026-11-11

- The three release workflows are numbered in the order they run (Release 1: prepare (dev), Release 2: Intel/AMD (amd64), Release 3: ARM (arm64)), so GitHub lists them in that order.

## [0.2.1] - 2026-11-11

Installing or updating to it works exactly as for 0.2.0.

- The setup wizard asks no gender questions. Its servant type cards no longer show the men-only checkbox (the template's choice is kept), and the leader step does not ask the gender when the leading position is men-only.
- In Settings, that checkbox is now named "Doar pentru frați", with a hint about roles that can be left open to everyone.
- Settings shows the app's version in its own card, "Despre aplicație".
- The Coolify guide was checked on a real server and now follows Coolify's actual buttons and fields.

## [0.2.0] - 2026-11-11

Coolify is now the main way to install the app ([deploy/COOLIFY.md](deploy/COOLIFY.md)).

- Coolify: one command prepares an empty server (`deploy/coolify-bootstrap.sh`: Coolify, its account, access to the images, the firewall) and prints one file to paste into Coolify. Coolify makes every secret key by itself; there are no variables to type on a new install.
- Recovery kit: the administrator downloads, from the last step of the setup wizard or from Settings, a file with every secret key the backups need on a new server. The app reminds you until it is downloaded.
- While no administrator account exists, every start of the backend prints a new setup code.
- The backend makes and keeps its own keys for push notifications.
- Settings shows the app's version.
- The backend refuses to start with a malformed e-mail encryption key, and keeps working when Coolify strips the `/api/v1` prefix (the log says how to fix it).
- The frontend no longer sees the backend's secret keys on Coolify.
- Moving an install made with the previous version of the app: [docs/guide/migrate-existing.md](docs/guide/migrate-existing.md).
- arm64 images: a second workflow, Release (ARM arm64), adds arm64 to an already published version, so `X.Y.Z` is one multi-arch image. The existing release workflow is now named Release (Intel/AMD amd64).
- Postgres 17. `update` refuses, before it stops anything, an install whose database was made by Postgres 15; such an install is reinstalled or restored from a backup into a new install.

## [0.1.1] - 2026-11-06

Installing or updating to it works exactly as for 0.1.0.

- The fonts are served by the app itself instead of being downloaded from Google Fonts while the frontend is built, so a build no longer depends on Google (the look is the same).
- The images carry OCI labels: a description, the version and the source repository, shown on their GHCR pages.
- Releases are published from GitHub Actions with one button (Actions → Release), with the same checks as before.
- Every pull request runs the backend, frontend and deploy script tests; the deploy script tests now pass on Linux too.

## [0.1.0] - 2026-11-06

The first version of the product for installing on your own server: one-command installation (`deploy/install.sh`), a startup wizard, the church's name and logo in Settings, updates with automatic rollback, scheduled backups (also to S3) with restore, changing the domain, installation on Coolify. Guides in `docs/guide/` and a reference for AI assistants in `docs/guide/ai/`.

### Note for existing installations

Documents (certificates, letters, the member record, the membership form, the secretariat report) take the church's name, address and logo from Settings. If the church name is empty, the app no longer issues certificates and letters and shows: "Completați numele bisericii în Setări înainte de a emite documente." (Romanian for "Fill in the church name in Settings before issuing documents."). Before updating, open Settings and fill in the church name; then update.
