# MAP-009 · Open the map from a member record

[Roadmap](../ROADMAP.md) · Live community map

**Status** Backlog

**Depends on** [MAP-001](MAP-001-access-and-privacy.md), [MAP-005](MAP-005-member-search-and-details.md)

**Implementation PR** —

## Goal

Open a member’s current address on the community map directly from the address card in their record.

## Acceptance criteria

- [ ] Show “Vezi pe hartă” on desktop and mobile only to users with member and precise map access. Recheck permissions on the server when opening the map.
- [ ] Focus the map on the current pin and select the correct person, including at a shared address. Use the member ID and keep names, address text and coordinates out of the URL.
- [ ] For street or locality estimates, focus on the area and label the precision clearly. Never mark an estimate as a home.
- [ ] When an address is missing, unresolved or no longer available, explain why and offer address review to authorized users. Never display a stale pin.
- [ ] Back navigation returns to the same member record.
