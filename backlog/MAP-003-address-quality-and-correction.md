# MAP-003 · Address quality and correction

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-001](MAP-001-access-and-privacy.md), [MAP-002](MAP-002-address-geocoding.md)

**Implementation PR** [#131](https://github.com/codin-dev/church-app/pull/131)

## Goal

Help the secretary find and fix missing or unreliable positions from Diagnostics or the map.

## Acceptance criteria

- [x] Show counts and filterable lists for manually confirmed, house number, street, locality, unmatched and missing addresses. Each record belongs to one category.
- [x] Allow authorized staff to edit the address or move and confirm a pin. Preserve confirmed pins across retries until the address changes.
- [x] Show approximate precision explicitly and never display a locality centroid as an exact home.

## Implementation notes

- Open the [review page](../frontend/src/app/dashboard/community-map/address-quality/page.tsx) from Diagnostics or the Secretariat menu. The full community map in [MAP-004](MAP-004-live-map-and-households.md) can link to the same route.
- The six categories are exclusive. Unlocated records show the reason or pending status. An estimated area starts without a selectable home pin until the reviewer chooses a point.
- Map and member viewing permissions are required for individual review. Address changes and manual confirmation additionally require member editing access. Stale versions are refused.
- Checked the [API](../backend/src/routes/__tests__/communityMap.routes.test.ts) on PostgreSQL, the [presentation rules](../frontend/src/app/dashboard/community-map/address-quality/quality.test.ts) in Node and the editing flow in desktop and mobile Chromium with synthetic records.
