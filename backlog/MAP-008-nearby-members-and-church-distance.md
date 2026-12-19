# MAP-008 · Nearby members and church distance

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-005](MAP-005-member-search-and-details.md), [MAP-006](MAP-006-density-and-filters.md)

**Implementation PR** [#131](https://github.com/codin-dev/church-app/pull/131)

## Goal

Find nearby residents and compare straight-line distances from the church.

## Acceptance criteria

- [x] Let authorized users select a member and search within 500 m, 1, 2, 5, 10, 20 or 50 km. Exclude the selected person.
- [x] Show distance bands around a verified church location. Label measurements as straight-line distances.
- [x] Exclude insufficiently precise positions from radius results and show the excluded count. Test points on the radius.

## Implementation notes

- Open a precise member position to start a search around that person. Open the church distance view to search around the confirmed church pin.
- Users with full map access and permission to manage settings can confirm or move the church pin. The app stores it in the existing church settings table.
- Results are sorted by distance. The server caps both searches at 50 km and counts active people omitted due to missing or approximate positions.
