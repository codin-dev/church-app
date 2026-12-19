# TIME-002 · Interactive year view

[Roadmap](../ROADMAP.md) · Church timeline

**Status** In review

**Depends on** [TIME-001](TIME-001-historical-entries.md)

**Implementation PR** [#134](https://github.com/codin-dev/church-app/pull/134)

## Goal

Let staff explore what happened in a year and open the underlying records.

## Acceptance criteria

- [x] Provide a year selector, animated playback with pause, month navigation and event type filters.
- [x] Show annual totals alongside dated entries, with distinct states for empty years and incomplete records.
- [x] Respect source permissions for totals, names and links. Support keyboard navigation and reduced motion.

## Verification

- Verified the timeline in Chromium on desktop and at a 360 px viewport with fictional records.
- Checked keyboard controls, focus return from event details, reduced-motion playback, year gaps, type filters, and undated pagination.
- Checked membership-only access, event-register-only access, and denial without either permission. Backend route tests exercise the independent permissions against PostgreSQL.
