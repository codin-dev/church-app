# MAP-010 · Public church location

[Roadmap](../ROADMAP.md) · Live community map

**Status** In review

**Depends on** [MAP-008](MAP-008-nearby-members-and-church-distance.md)

**Implementation PR** [#137](https://github.com/codin-dev/church-app/pull/137)

## Goal

Help a visitor find the church building and open directions from the public homepage.

## Acceptance criteria

- [x] Show the configured church address and locality in a responsive public homepage section. Use the existing church settings as the address source.
- [x] Let an authorized settings manager preview and publish the building pin confirmed through MAP-008. Use the same coordinates for the public map and directions.
- [x] When the address exists and a public pin is unavailable, show the address without a map or directions pin. Hide the section when the address is absent.
- [x] Recheck the public pin when the configured street address or locality changes. Allow a settings manager to hide the pin without removing its use for internal church distances.
- [x] Expose only church-building data in the public location response. Keep member locations, names, households and internal settings outside the response.
- [x] Test configured, missing, unpublished and changed addresses. Verify the public page while signed out on desktop and mobile, and verify that the directions link targets the confirmed location.

## Implementation notes

The public location endpoint reads a dedicated building-only projection of church settings and the MAP-008 pin. The address and pin transitions are covered by PostgreSQL route tests. The signed-out frontend was checked in Chromium on desktop and a mobile viewport with a fictitious location response, including the directions destination.
