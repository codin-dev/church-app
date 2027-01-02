# Church Management System - API Documentation

Base URL: `http://localhost:3000/api/v1`

## Authentication

All authenticated endpoints require a Bearer token in the Authorization header:
```
Authorization: Bearer YOUR_JWT_TOKEN
```

### POST /auth/login
Login to the system.

**Body:**
```json
{
  "email": "admin@church.ro",
  "password": "Admin123!"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc...",
    "user": {
      "id": 1,
      "email": "admin@church.ro",
      "roles": ["admin"],
      "permissions": ["manage_users", "manage_members", ...]
    }
  }
}
```

### POST /auth/refresh
Refresh access token.

**Body:**
```json
{
  "refreshToken": "eyJhbGc..."
}
```

### POST /auth/change-password
Change current user's password (requires authentication).

**Body:**
```json
{
  "oldPassword": "OldPassword123",
  "newPassword": "NewPassword123"
}
```

Every other session of the account ends. The response carries new tokens for the device that made the change
(`data.accessToken`, `data.refreshToken`); its old tokens stop working. Resetting a password with a reset link
(`POST /auth/reset-password`) ends every session.

### POST /auth/logout
Ends the session of a refresh token on the server (no access token needed).

**Body:**
```json
{
  "refreshToken": "..."
}
```

### GET /auth/me
Get current user information (requires authentication).

---

## Members

### GET /members
List members with the `view_members` permission. GET accepts only these query parameters.

- `page` defaults to 1.
- `limit` defaults to 20 and accepts 1 through 1000.
- `sortBy` defaults to `full_name`.
- `sortOrder` accepts `ASC` (default) or `DESC`.
- `includeRoles` includes roles when set to `true`.

### POST /members/search
Search members with the same permission and response as GET. Send pagination, sorting and filters together in the JSON body.

**Migrating from GET** — For member searches, certificate request searches and both member exports, move personal filters out of the URL. These POST endpoints require `Content-Type: application/json` and a flat object of strings, numbers or booleans. Use `{}` for defaults. Query parameters on POST and unsupported query parameters on GET return HTTP 400.

Optional member filters include the following.

- `search` searches by name, email or phone.
- `familyId` selects a family.
- `isRegistered` accepts `true` or `false`.
- `gender` accepts `M` or `F`.
- `minAge` and `maxAge` each accept 1 through 120.
- `maritalStatus` and `memberMethod` filter by the corresponding member fields.
- `memberStatus` defaults to `active`; it also accepts `transfer`, `excluded`, `deceased`, `manual`, `inactive` (all non-active people who have not been deleted), or `all` (active and inactive).
- `memberSinceFrom` and `memberSinceTo` specify membership dates in ISO 8601 format.
- `tags` is a comma-separated string of tag IDs. Members matching any selected tag qualify.

**Example body**

```json
{"search":"Ion","isRegistered":true,"page":1,"limit":20,"tags":"1,2"}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "members": [],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 0,
      "totalPages": 0
    }
  }
}
```

### GET /members/:id
Get a specific member by ID.

### POST /members
Create a new member.

**Body:**
```json
{
  "first_name": "Ion",
  "last_name": "Popescu",
  "birth_date": "1990-05-15",
  "gender": "M",
  "marital_status": "M",
  "email": "ion@example.com",
  "phone_number": "+40712345678",
  "family_id": 3,
  "baptism_date": "2005",
  "baptism_church": "Biserica Centrală",
  "address_city": "București",
  "address_street": "Str. Libertății",
  "address_street_no": "25",
  "is_registered_member": true,
  "member_since": "2020-01-15",
  "member_method": "B"
}
```

### PUT /members/:id
Update a member.

### DELETE /members/:id
Soft delete a member.

### GET /members/family/:familyId
Get all members of a specific family.

### GET /members/:id/history
### GET /families/:id/history
### GET /access/roles/:id/history
### GET /access/users/:id/history
Change history, newest first. Admin only. A member's history includes their family links;
a family's history includes its own fields and every link in it.

Every write to `members`, `families` and `family_relationships` is
recorded by database triggers (`audit_log`, migrations 057 and 059), whichever code path made it, with each field's value
before and after. Code that writes to these tables must run inside `withAuditActor` (or call
`setAuditActor` on its transaction) so the entry names who acted. Rows written by one
transaction are returned as one entry. (Songs moved to the songs hub; migration 090 removed their history.)

**Query:** `before` (optional) — the previous page's `nextBefore`, to load older entries. Pages hold
10 entries. A role's history comes from `access_audit_log`: renames, permissions granted or taken
away (as "Nu" / "Da") and who was given or lost the role. An account's history: roles given or
taken away, invitation, deactivation, sessions and password resets.

**Response:**
```json
{
  "success": true,
  "data": {
    "entries": [
      {
        "id": 42,
        "actorName": "Popescu Ana",
        "source": "profile",
        "text": "Popescu Ana a modificat fișa din profilul propriu",
        "changes": [{ "field": "42-phone_number", "label": "Telefon", "from": "0722 111 222", "to": "0733 111 222" }],
        "createdAt": "2026-10-18T07:54:34.082Z"
      }
    ],
    "hasMore": false,
    "nextBefore": null
  }
}
```

---

## Families

### GET /families
List all families.

### GET /families/:id
Get a specific family.

### GET /families/:id/members
Get a family with all its members.

### POST /families
Create a new family.

**Body:**
```json
{
  "familyName": "Familia Popescu"
}
```

### PUT /families/:id
Update a family name.

### DELETE /families/:id
Delete a family (only if no members are associated).

---

## Registration Requests

### GET /registrations
List all registration requests.

**Query Parameters:**
- `status` - Filter by status (pending/approved/rejected)

### GET /registrations/:id
Get a specific registration request.

### POST /registrations
Submit a new registration request (public endpoint).

**Body:**
```json
{
  "first_name": "Maria",
  "last_name": "Ionescu",
  "birth_date": "1995-03-20",
  "gender": "F",
  "email": "maria@example.com",
  "phone_number": "+40723456789",
  "marital_status": "S",
  "baptism_date": "2010",
  "baptism_church": "Biserica Betania",
  "address_city": "Cluj-Napoca",
  "notes": "Doresc să devin membru"
}
```

### POST /registrations/:id/approve
Approve a registration request (creates member + generates PDF).

**Permissions:** `approve_registrations`

**Response:**
```json
{
  "success": true,
  "message": "Cerere aprobată și membru creat cu succes",
  "data": {
    "registration": {...},
    "member": {...},
    "pdfPath": "/uploads/registrations/registration_123_1234567890.pdf"
  }
}
```

### POST /registrations/:id/reject
Reject a registration request.

**Body:**
```json
{
  "reason": "Date incomplete"
}
```

---

## Certificates

### POST /certificates/public/verification
Send a short-lived verification code to an email address or phone number.

**Body:** `{ "channel": "email" | "phone", "contact": "..." }`

### POST /certificates/public/verification/confirm
Confirm the code. Returns a one-time verification token for submitting the request.

**Body:** `{ "challengeId": "...", "code": "123456" }`

### POST /certificates/public/requests
Submit a school certificate request without an account. The contact-verification token expires and can be used only once. Staff must verify the applicant manually before approval.

**Body:** Includes the verification token, `certificateType` (`sunday_school` or `sunday_school_initial`), applicant and child names, school, class, optional dated grades, and `privacyNoticeAccepted: true`.

### GET /certificates/requests
Authenticated members see their own requests. Authorized staff see all requests. The only optional query parameter is `status` (`pending`, `approved`, `rejected` or `issued`).

### POST /certificates/requests/search
Search with the same access rules. Send optional `status` and `certificateType` in a JSON body without query parameters. Valid types are `membership`, `transfer`, `sunday_school` and `sunday_school_initial`.

```json
{"status":"pending","certificateType":"membership"}
```

### POST /certificates/requests
Create an authenticated member's certificate request.

### GET /certificates/requests/:id/next-number
Preview the document registry number the request's certificate will get on approval (shown in the approval dialog). Nothing is reserved until the request is approved.

**Permissions:** `approve_certificates`

**Response:** `{ "success": true, "data": { "nextNumber": "147" } }` (string)

### POST /certificates/requests/:id/approve
Approve and issue a certificate. The certificate number is taken automatically from the document registry; the body no longer accepts `certificateNumber`. Public submissions additionally require `confirmPublicApplicant: true` after staff have verified the applicant.

**Permissions:** `approve_certificates`

Approval notifications are sent to the contact method verified with the applicant.

### POST /certificates/requests/:id/regenerate
Regenerate an issued certificate PDF from updated data. The existing registry number is kept; the body no longer accepts `certificateNumber`.

**Body:** `{ "updatedData": { ... } }`

**Permissions:** `approve_certificates`

Refused (400) when the certificate's registry number was cancelled: such a certificate is re-issued instead.

### POST /certificates/:id/reissue
Re-issue a certificate whose registry number was cancelled. Takes a new outgoing number from the document registry (same subject, linked to the request's incoming number when it has a live one), renders a new PDF with the new number and its registry date, and gives the certificate the new number and file. The original issue date and issuer are kept. The cancelled number stays in the registry and keeps pointing at the certificate. `:id` is the certificate id (not the request id).

If rendering or saving fails, only the new number is cancelled (`Eroare la generare`) and the error is returned. A closed current year returns `409`.

**Permissions:** `approve_certificates`

**Errors:** `400` `Adeverința are deja un număr valid. Folosește «Regenerează».` when the certificate has a live number (or none in the registry); `404` when the certificate does not exist.

**Response:** `{ "success": true, "message": "Adeverință emisă din nou cu număr nou", "data": { "request": { ... }, "certificate": { ... } } }`

---

## Document Registry

Numbered log of incoming and outgoing documents, one numbering sequence per year. Years and dates use the `Europe/Bucharest` time zone. Rows are never deleted: a wrong entry is cancelled with a reason. The number, year, date and direction of a row never change. Registration, baptism and certificate requests take their number automatically; other numbers are taken by hand.

Numbers are displayed as `Nr. {number} / {dd.MM.yyyy}`, for example `Nr. 147 / 22.10.2026`.

A closed year is read-only: taking a number, cancelling or editing text there returns `409` with `Anul {year} este închis.`

### GET /registry/years
List registry years with their counters.

**Permissions:** `view_document_registry`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "year": 2026,
      "nextNumber": 148,
      "startNumber": 1,
      "startConfirmed": true,
      "closedAt": null,
      "closedByName": null,
      "closingNote": null,
      "usedCount": 147,
      "cancelledCount": 2,
      "isCurrent": true
    }
  ]
}
```

### PUT /registry/years/:year/start
Set the first number of a year (for example to continue a paper register). Allowed only while the year is open and before any number other than imported ones was taken (otherwise 409). `startNumber` must be greater than the highest imported number (otherwise 400).

**Body:** `{ "startNumber": 1 }` (positive integer)

**Response:** the updated year (`data`).

**Permissions:** `manage_document_registry`

### POST /registry/years/:year/close
Close a year. After this the year is read-only.

**Response:** the updated year (`data`).

**Permissions:** `manage_document_registry`

### GET /registry/years/:year/pdf
Download the yearly register as a landscape PDF (`registru_{year}.pdf`). Rows are in ascending number order; cancelled rows show `Anulat: {reason}` in the notes column.

**Permissions:** `view_document_registry`

### GET /registry
List the entries of one year.

**Query:** `year` (4 digits, default: current year), `direction` (`in` | `out`), `cancelled` (`true` for cancelled rows only), `q` (text search)

**Permissions:** `view_document_registry`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 301,
      "year": 2026,
      "number": 147,
      "registeredOn": "2026-10-22",
      "direction": "out",
      "category": "certificate",
      "subject": "Adeverință școală duminicală",
      "counterparty": "Ion Popescu",
      "sourceType": "certificate_request",
      "sourceId": 55,
      "sourceExists": true,
      "linkedEntryId": 290,
      "linkedNumber": 140,
      "resolvedByNumber": null,
      "isLegacyImport": false,
      "createdBy": 4,
      "createdByName": "Maria Ionescu",
      "cancelledAt": null,
      "cancelledByName": null,
      "cancelReason": null
    }
  ]
}
```

### POST /registry
Take the next number by hand. Returns `201` with the new entry.

**Body:** `{ "direction": "in" | "out", "subject": "...", "counterparty": "..." }` (`counterparty` optional)

**Permissions:** `take_registry_numbers`

### PATCH /registry/:id
Edit the text of an entry (`subject`, `counterparty`). Number, date and direction cannot be changed.

**Body:** `{ "subject": "...", "counterparty": "..." }`

**Permissions:** `take_registry_numbers`

### POST /registry/:id/cancel
Cancel an entry. The number stays in the register, marked as cancelled.

**Body:** `{ "reason": "..." }` (required)

**Permissions:** `cancel_registry_numbers` (admin, secretary and the senior pastor). Asking for a number does not give the right to cancel it; without the permission the request is refused with `403`.

---

## Reports

### GET /reports/members and GET /reports/members/enhanced-export
Both exports require `export_data` and return a downloadable file. GET accepts only the optional `format` query parameter. Choose `excel` for XLSX or `csv` for CSV. The standard report defaults to Excel and the enhanced export defaults to CSV.

### POST /reports/members and POST /reports/members/enhanced-export
For filtered downloads, send `format` and the filters in a JSON body without query parameters. The permissions, file formats and defaults match GET.

Both accept `search`, `familyId`, `isRegistered`, `gender`, `minAge`, `maxAge`, `maritalStatus`, `memberMethod` and `memberStatus`. Only the enhanced export supports `tags`.

**Example body for the enhanced export**

```json
{"format":"csv","isRegistered":true,"tags":"1,2"}
```

### GET /reports/demographics
Get demographics statistics.

**Response:**
```json
{
  "success": true,
  "data": {
    "totalMembers": 250,
    "registeredMembers": 180,
    "aparținători": 70,
    "gender": {
      "male": 120,
      "female": 130
    },
    "ageGroups": {
      "0-12": 45,
      "13-17": 30,
      "18-35": 85,
      "36-55": 60,
      "56+": 30
    },
    "maritalStatus": {
      "single": 90,
      "married": 140,
      "widowed": 15,
      "divorced": 5
    },
    "membershipMethod": {
      "baptism": 150,
      "transfer": 30,
      "notApplicable": 70
    }
  }
}
```

### GET /reports/birthdays
Generate birthday report for a specific month.

**Query Parameters:**
- `month` - Month number (1-12, required)

**Example:**
```
GET /reports/birthdays?month=5
```

**Response:**
```json
{
  "success": true,
  "message": "Raport aniversări generat cu succes",
  "data": {
    "filePath": "/uploads/exports/aniversari_Mai_1234567890.xlsx"
  }
}
```

### GET /reports/growth
Generate growth report for a date range.

**Query Parameters:**
- `startDate` - Start date (ISO 8601, required)
- `endDate` - End date (ISO 8601, required)

**Example:**
```
GET /reports/growth?startDate=2024-01-01&endDate=2024-12-31
```

---

## Songs Hub Connection

Administrator-only endpoints (except `GET /songs-hub/link`). Songs live in the songs hub; church-app keeps only this
connection and the OpenID Connect provider below.

### GET /songs-hub/link
Where the "Cântări" menu leads. Needs `view_songs`; answers `404` when the `songs` module is off. Never returns the
client secret.

**Response (200), connected:** the hub's login page for this church, in the same tab.
```json
{ "success": true, "data": { "connected": true, "url": "https://hub.exemplu.ro/login?client=hub_AbCdEf0123456789" } }
```
**Not connected:** `"data": { "connected": false, "canConnect": true }`; `canConnect` is true only for an
administrator (whoever may call the routes below), who is sent to the hub settings page.

### GET /songs-hub
Connection status.

**Response (200):**
```json
{
  "success": true,
  "data": { "connected": true, "hubName": "Biblioteca de cântări", "hubUrl": "https://hub.exemplu.ro", "connectedAt": "2026-11-17T09:00:00.000Z" }
}
```
When no hub is connected: `"data": { "connected": false }`.

### POST /songs-hub/connect
Connects the church to the hub that issued the enrollment code. Only one hub can be connected at a time.

**Request:**
```json
{ "code": "https://hub.exemplu.ro/e/AbCdEf0123456789_-xyz" }
```

**Response (200):** the status, as in `GET /songs-hub`.

**Errors** (the messages are shown to the administrator, in Romanian):

| Status | Message | When |
|---|---|---|
| 400 | `Codul de conectare nu este valid.` | The code is not an `https://<host>/e/<secret>` URL, or the host is internal |
| 400 | `Biblioteca de cântări a refuzat codul. Cere un cod nou.` | The hub answered with a 4xx, or with an unusable body |
| 409 | `Biserica este deja conectată la o bibliotecă de cântări.` | A hub is already connected |
| 502 | `Biblioteca de cântări nu a putut fi contactată. Încearcă din nou.` | The hub did not answer, in time or at all |

### DELETE /songs-hub
Disconnects the hub and ends every session and token it holds. Returns the status (`connected: false`). Harmless when no hub is connected.

---

## OpenID Connect Provider

Under `/oidc` the backend is a standard OpenID Connect provider (authorization code flow with PKCE) for the connected songs hub. The issuer is `<PUBLIC_URL>/api/v1/oidc`. The routes are mounted without the authentication middleware and answer `404` (`{"error":"not_found"}`) until an administrator connects a hub, and again once it is disconnected. Only the client created by `POST /songs-hub/connect` is accepted.

| Endpoint | Purpose |
|---|---|
| `GET /oidc/.well-known/openid-configuration` | Discovery document |
| `GET /oidc/auth` | Authorization endpoint (browser) |
| `POST /oidc/token` | Token endpoint (hub server) |
| `GET /oidc/jwks` | Signing keys (ES256) |
| `GET /oidc/me` | UserInfo: `sub`, `name` and the `songs` claim (the user's songs permissions; no email, no member data) |
| `POST /oidc/token/revocation` | Token revocation |

Scopes: `openid`, `profile`, `songs`, `offline_access` (refresh tokens need `prompt=consent`). Every authorization goes through the confirm step below. There is no logout endpoint: the hub logs out locally and may revoke its refresh token. When the provider cannot go on (for example an expired login), the browser gets a short Romanian HTML page titled `Conectarea nu a reușit`, without error details.

**Rate limits** (per IP, one-minute window, `429` when exceeded): 60 requests per minute for the browser endpoints (`auth`, interaction; a congregation on one church Wi-Fi shares an address), 600 per minute for the hub's server endpoints (discovery, `token`, `token/revocation`, `jwks`, `me`).

### GET /oidc/interaction/:uid
The provider sends the browser here after `/oidc/auth`. Redirects (303) to the frontend page `/oidc/continue/:uid`.

### POST /oidc/interaction/:uid/confirm
Confirms the login with the current church-app session. Requires `Authorization: Bearer`, and the interaction cookie the browser received at `/oidc/auth` (send credentials).

**Response (200):** `{ "redirectTo": "https://hub.exemplu.ro/auth/callback?code=...&state=..." }`

### POST /oidc/interaction/:uid/abort
Cancels the login. No bearer token needed (the interaction cookie is). **Response (200):** `{ "redirectTo": "..." }` pointing at the hub with `error=access_denied`.

**Error (both POST endpoints), 410:** the interaction expired, was started in another browser or is already finished.
```json
{ "error": "Cererea de conectare a expirat. Deschide din nou biblioteca de cântări." }
```

---

## Error Responses

All endpoints return consistent error responses:

**400 Bad Request:**
```json
{
  "success": false,
  "message": "Email invalid"
}
```

**401 Unauthorized:**
```json
{
  "success": false,
  "message": "Token lipsă"
}
```

**403 Forbidden:**
```json
{
  "success": false,
  "message": "Nu aveți permisiunea necesară pentru această acțiune"
}
```

**404 Not Found:**
```json
{
  "success": false,
  "message": "Membrul nu a fost găsit"
}
```

**500 Internal Server Error:**
```json
{
  "success": false,
  "message": "Eroare internă a serverului"
}
```

---

## Permissions

### User Roles & Permissions

**Admin** (all permissions):
- manage_users
- view_users
- manage_members
- view_members
- edit_members
- delete_members
- approve_registrations
- view_registrations
- issue_certificates
- approve_certificates
- view_certificates
- generate_reports
- export_data
- send_bulk_messages
- manage_settings
- manage_roles

**Pastor**:
- view_users
- manage_members, view_members, edit_members
- approve_registrations, view_registrations
- issue_certificates, approve_certificates, view_certificates
- generate_reports, export_data
- send_bulk_messages
- manage_settings

**Secretary**:
- manage_members, view_members, edit_members
- approve_registrations, view_registrations
- view_certificates
- generate_reports, export_data

**Member**:
- view_certificates (own only)

---

## Rate Limiting

- **Window:** 15 minutes
- **Max Requests:** 100
- **Message:** "Prea multe cereri. Încercați din nou mai târziu."

---

## Date Formats

- **Input:** ISO 8601 (YYYY-MM-DD)
- **Output:** DD.MM.YYYY (Romanian format)

---

## File Uploads

Generated files are stored in:
- `/uploads/registrations/` - Registration PDFs
- `/uploads/certificates/` - Certificate PDFs
- `/uploads/exports/` - Excel/CSV reports

---

## Testing with cURL

### Login
```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@church.ro","password":"Admin123!"}'
```

Set the shell variable `ACCESS_TOKEN` to the access token returned by login before running the authenticated examples.

### Get Members
```bash
curl "http://localhost:3000/api/v1/members?page=1&limit=10" \
  --oauth2-bearer "$ACCESS_TOKEN"
```

### Create Member
```bash
curl -X POST http://localhost:3000/api/v1/members \
  -H "Content-Type: application/json" \
  --oauth2-bearer "$ACCESS_TOKEN" \
  -d '{
    "first_name":"Ion",
    "last_name":"Popescu",
    "birth_date":"1990-01-15",
    "gender":"M",
    "email":"ion@example.com"
  }'
```

### Download a filtered member report
```bash
curl --fail --output members.xlsx http://localhost:3000/api/v1/reports/members \
  --oauth2-bearer "$ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"format":"excel","isRegistered":true}'
```

---

**Total Endpoints:** 40+
**Last Updated:** 2026-12-18
