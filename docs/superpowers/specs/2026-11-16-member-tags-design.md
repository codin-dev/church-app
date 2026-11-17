# Member tags — design

## Intent

The secretary needs to mark members for follow-up work: «Necesită actualizare», «Necesită clarificarea
membralității», and whatever else comes up. Then find those members again, in the members list and in the export.
Tags are an internal working tool for the people who handle member records.

Built **before** the member data update request (`2026-11-16-member-update-request-design.md`), which puts the
built-in tag «Necesită actualizare» on the member when a request is sent.

## Goals

- A church-wide list of tags. A member can have any number of them.
- Put and remove tags from the member record and from the members list (row menu), picking an existing tag or
  creating a new one on the spot.
- Filter the members list and the member export by tags; the export has a column with each member's tags.
- Every tag put on or removed from a member is in the member's history, with who and when.
- A built-in tag «Necesită actualizare», shipped with every install.

## Non-goals

- Tagging many members at once (selection in the list). Not now; possibly later, together with sending update
  requests to many members.
- Colours or icons on tags.
- Dates shown on tags. When a tag was put on is in the history only.
- Tags on families or other records.

## Anti-goals

- **Members never see their own tags**: not in Profil, not in any page or email they get, not on public pages. A tag
  can say something internal.
- **Too many near-duplicate tags.** Picking an existing tag must be the easy path; creating one is an explicit step,
  and names are unique ignoring case and diacritics.

## Approaches considered

- **Tags table + member↔tag link table (chosen).** Rename once and it changes everywhere; one list to pick from;
  the link table gets the same audit trigger as `family_relationships`.
- Free-text array on `members`: no shared list, renames impossible, duplicates guaranteed. Rejected.

## Design

### Data

Migration `087_member_tags.sql`:

- `member_tags` — `id`, `name` (VARCHAR 60, NOT NULL), `system_key` (VARCHAR 40, UNIQUE, NULL for tags the church
  creates), `created_by`, `created_at`, `updated_at`. Unique index on the name folded for case and diacritics
  (`lower(unaccent(name))` if `unaccent` is available on the supported Postgres images, otherwise a normalised
  `name_key` column written by the service).
- `member_tag_assignments` — `member_id` → `members(id)`, `tag_id` → `member_tags(id) ON DELETE CASCADE`,
  `assigned_by`, `assigned_at`; PK (`member_id`, `tag_id`).
- Seed row: «Necesită actualizare» with `system_key = 'needs_update'`. A system tag can be renamed, not deleted.
- Audit: add `member_tag_assignments` to `audit_row_change()` like `family_relationships`, with actions
  `tag_added` / `tag_removed`, recorded on the member (`entity_type = 'member'`). `history.ts` words them
  «a pus eticheta „X”» / «a scos eticheta „X”». The trigger stores the tag name in the audit row, so an entry keeps the name the tag had then (renamed or deleted tags do not rewrite history).
- Renaming a tag: not in members' history (it is a change to the tag, not to a member).
- Deleting a tag removes it from every member; the service deletes the assignments first, then the tag, in one
  transaction, so each removal is recorded in the member's history under the tag's name.
- Merging duplicate members (`memberMergeGuard` / merge flow) carries the tags over to the kept member.
- Seeder in `backend/seeds/` putting a couple of example tags on example members.

### Access

- Seeing tags (on the record, in the list, in filters, in the export): `view_members`.
- Putting/removing tags on a member, and creating a tag on the spot: `edit_members`.
- Renaming and deleting tags (the management page): `manage_members`. (My call; same zone.)
- `GET /members/me` / Profil and every member-facing or public endpoint never include tags.

### API (under the existing members routes)

- `GET /member-tags` — all tags with the number of members on each.
- `POST /member-tags` — create (`edit_members`); 409-style validation error when the folded name exists.
- `PUT /member-tags/:id`, `DELETE /member-tags/:id` — rename / delete (`manage_members`); delete of a system tag is
  refused.
- `GET /members/:id/tags` — the member's tags (`view_members`).
- `PUT /members/:id/tags` — set the member's tags to a list of tag ids (`edit_members`), in one transaction with
  the audit actor set.
- Members list and enhanced export accept `tags=<id>,<id>`: members having **any** of them.

### UI

- **Tag picker** (one component, used on the record and from the list): checkboxes for existing tags with a search
  box; typing shows matching tags first (ignoring case and diacritics); «Creează eticheta „…”» appears only when no
  tag has that name.
- **Member record**: an «Etichete» line near the top with the tag chips and an edit button opening the picker.
- **Members list**: tag chips under the member's name (desktop table and mobile list); «Etichete» in the row actions
  menu opens the picker for that member.
- **Filters**: a «Etichete» multi-select in `MembersFilters`; the same in the member export page.
- **Export**: column «Etichete» with the names joined by «, ».
- **Settings → «Etichete membri»**: list with member counts, rename, delete (confirmation says how many members have
  it); the built-in tag shows it cannot be deleted.

### Repo obligations

- One line under `## [Unreleased]` in `CHANGELOG.md`.
- Tests: unique folded names, system tag not deletable, set-tags route authorization, audit entries for add/remove/
  delete, the list/export `tags` filter, tags absent from the Profil endpoint, merge carries tags.

## Left to the builder

- Component split and file names (files under ~300-400 lines).
- Maximum number of chips shown on a list row before «+N».
- Sort order of tags (alphabetical, built-in first or not).
