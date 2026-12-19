# MAP-004 · Live map and households

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-001](MAP-001-access-and-privacy.md), [MAP-002](MAP-002-address-geocoding.md)

**Implementation PR** [#131](https://github.com/codin-dev/church-app/pull/131)

## Goal

Explore the current directory on desktop and mobile in both themes.

## Acceptance criteria

- [x] Fit the map to available positions, animate cluster expansion on zoom and show a useful empty state.
- [x] Switch between people and households. Distinguish units in the same building and relatives at different addresses. Flag uncertain groupings.
- [x] Refresh open maps after address, geocoding or membership changes without a manual reload. Remove obsolete pins immediately when an address is invalidated.

## Implementation

- Open `/dashboard/community-map` with precise location access. Check cluster totals in both modes and open a shared pin to inspect separate units.
- Change a member address in another tab. The old location disappears on the next notification. A replacement appears once precise coordinates are available.
- With aggregate access alone, verify that only eligible cells appear. The browser refreshes counts every ten seconds.
