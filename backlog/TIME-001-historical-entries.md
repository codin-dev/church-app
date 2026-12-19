# TIME-001 · Historical entries

[Roadmap](../ROADMAP.md) · Church timeline

**Status** In review

**Depends on** None

**Implementation PR** [#134](https://github.com/codin-dev/church-app/pull/134)

## Goal

Build a reliable chronology from membership dates, status changes and the event register.

## Acceptance criteria

- [x] Use effective dates for arrivals, departures and returns. Avoid duplicate entries from overlapping sources.
- [x] Include baptisms, blessings, weddings, ordinations and funerals. Keep unlinked names as recorded without inferring identity.
- [x] Flag incomplete years and uncertain dates. Never substitute import dates for missing event dates.

## Data API

- `GET /api/v1/church-timeline/years` returns the recorded years and their entry counts, the recorded range for each permitted source, and the number of undated entries.
- `GET /api/v1/church-timeline/years/:year` returns entries in ascending calendar order, counts by event kind, and coverage indicators. A year outside a source's dated range is flagged as incomplete. A year inside the range remains unverified because the records cannot establish that all events were entered.
- `GET /api/v1/church-timeline/undated?page=1` returns up to 50 entries for review. Missing and unverified dates are separate from year totals. The legacy status-history migration used update dates as a fallback. Migration 097 preserves those rows and flags dates near the migration that cannot be corroborated by the stored departure date.

The endpoints apply member and event-register permissions independently. The membership feed uses registered members, includes former members, and excludes soft-deleted records. A same-status correction replaces the recorded date of that change. Register events preserve the original participant text. A recorded baptism and a membership arrival are separate entries even when they take place on the same day.

The interactive year view belongs to [TIME-002](TIME-002-interactive-year-view.md).
