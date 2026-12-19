# AGM-002 · Concurrent check-in

[Roadmap](../ROADMAP.md) · Live general assembly

**Status** Backlog

**Depends on** [AGM-001](AGM-001-eligibility-and-invitations.md)

**Implementation PR** —

## Goal

Let multiple operators record arrivals by name or individual QR code.

## Acceptance criteria

- [ ] Accept only eligible participants with a valid meeting-specific identifier. Keep personal data out of QR payloads.
- [ ] Count simultaneous scans once and show the duplicate result to the second operator.
- [ ] Allow authorized corrections with a record of who changed attendance and when.
