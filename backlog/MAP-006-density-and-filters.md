# MAP-006 · Density and filters

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-004](MAP-004-live-map-and-households.md)

**Implementation PR** [#131](https://github.com/codin-dev/church-app/pull/131)

## Goal

Compare where groups live and let authorized staff inspect individual addresses on the map.

## Acceptance criteria

- [x] Combine age, gender, membership status, locality and tag filters. Provide a clear reset action.
- [x] Update clusters, heatmap and totals together. Distinguish people from households and report how many results lack usable coordinates.
- [x] Prevent approximate locations from creating artificial density peaks.
- [x] Open a density cell to see the matching addresses and residents when the viewer has precise map access.

## Implementation notes

- The membership filter distinguishes registered members and adherents in the active directory.
- Filters are available only with individual location access. Aggregate users can switch between area counts and density using the same thresholded cells.
- Each household is counted once when at least one resident matches. The missing-position total is a count of people.
- The density legend uses fixed count bands. Only house-level and confirmed coordinates contribute.
