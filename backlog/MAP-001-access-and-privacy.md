# MAP-001 · Access and privacy

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** None

**Implementation PR** [#131](https://github.com/codin-dev/church-app/pull/131)

## Goal

Give administrators separate controls over map access and precise locations.

## Acceptance criteria

- [x] Enforce both permissions on the server for layers, search, counts and details.
- [x] Keep names, addresses and exact coordinates out of aggregate responses. Suppress small groups that could identify a household, including after filtering.
- [x] Test direct requests with each permission combination and after revocation.

## Implementation notes

- The overview counts only active, undeleted people with confirmed or house-level positions. Each fixed 0.02-degree cell must contain at least five distinct street addresses and five distinct positions. The visible count excludes suppressed cells.
- Individual pins, name search and details require both map permissions plus `view_members`. The admin role retains its existing access.
- The aggregate overview and density layer use the same fixed cells. [MAP-006](MAP-006-density-and-filters.md) enables filters only for roles with access to individual locations. Tests verify that aggregate roles cannot obtain cohort counts.
- Verified with the PostgreSQL route tests in [communityMap.routes.test.ts](../backend/src/routes/__tests__/communityMap.routes.test.ts).
