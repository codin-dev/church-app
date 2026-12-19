# MAP-011 · Hybrid geocoding and source comparison

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-002](MAP-002-address-geocoding.md), [MAP-003](MAP-003-address-quality-and-correction.md)

**Implementation PR** [#138](https://github.com/codin-dev/church-app/pull/138)

## Goal

Improve current member addresses with optional external geocoding and let staff compare candidates from the available sources.

## Acceptance criteria

- [x] Use the local Romanian index first for automatic geocoding. If the match is absent or insufficiently precise, try enabled and available TomTom and Geoapify providers. Keep external providers opt-in and retain local lookup when neither provider is enabled.
- [x] Add source comparison to Address Quality for all eligible active members or only explicitly selected members. Preview the scope and estimated external requests before queuing the batch. Compare the local index and every enabled provider available for that run.
- [x] Show each source's result, precision, and disposition. Make disagreement, quota exhaustion, provider failures and incomplete comparisons visible. Show candidates for review before replacing any existing usable pin.
- [x] Keep manually confirmed pins unchanged during comparison and automatic runs. Discard results from outdated addresses and group duplicate address lookups where the provider allows it.
- [x] Keep API credentials on the server. Send only the address fields needed for matching, and keep names, apartment details and credentials out of external requests and logs. Verify provider quotas and result retention terms in the official documentation before implementing caching.
- [x] Verify offline operation, an unavailable provider, conflicting results, selected and all-member batches, manual pin protection and updates to an address during a run with synthetic fixtures.

## Implementation notes

Comparison results expire after seven days. The provider tests use synthetic addresses and responses. TomTom data storage and cross-provider comparison require separate server opt-ins backed by the applicable agreement.
