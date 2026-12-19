# MAP-002 · Address geocoding

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-001](MAP-001-access-and-privacy.md)

**Implementation PR** [#131](https://github.com/codin-dev/church-app/pull/131)

## Goal

Turn current addresses into reusable map positions without exposing the directory.

## Acceptance criteria

- [x] Process existing addresses in batches and queue new or changed addresses. Retry temporary failures without duplicating work.
- [x] Use an offline Romanian index bundled with the standard install. Require no provider account, network lookup or extra configuration. Keep names, unit details and full addresses out of logs.
- [x] Discard stale results after an address change. Leave ambiguous matches for review.

## Implementation notes

- The [offline index](../docs/guide/geocoding.md) is built from public Romanian map data. No address is submitted to a third party. The directory has no county field, so repeated locality names require review.
- Migration 094 queues current addresses. The worker groups pending jobs by address, reuses automatic results and discards obsolete job IDs. Confirmed pins belong only to the person whose address was checked.
- [MAP-003](MAP-003-address-quality-and-correction.md) will expose address quality and manual corrections. Read precision from member_locations and distinguish pending, ambiguous, failed and unmatched jobs when no pin exists.
- Tested with [synthetic addresses](../backend/src/services/__tests__/GeocodingProvider.test.ts) and [isolated PostgreSQL databases](../backend/src/services/__tests__/GeocodingService.test.ts).
