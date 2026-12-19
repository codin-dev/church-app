# MAP-009 · Open the map from a member record

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-001](MAP-001-access-and-privacy.md), [MAP-005](MAP-005-member-search-and-details.md)

**Implementation PR** [#131](https://github.com/codin-dev/church-app/pull/131)

## Goal

Open a member’s current address on the community map directly from the address card in their record.

## Acceptance criteria

- [x] Show “Vezi pe hartă” on desktop and mobile only to users with member and precise map access. Recheck permissions on the server when opening the map.
- [x] Focus the map on the current pin and select the correct person, including at a shared address. Use the member ID and keep names, address text and coordinates out of the URL.
- [x] For street or locality estimates, focus on the area and label the precision clearly. Never mark an estimate as a home.
- [x] When an address is missing, unresolved or no longer available, explain why and offer address review to authorized users. Never display a stale pin.
- [x] Back navigation returns to the same member record.
