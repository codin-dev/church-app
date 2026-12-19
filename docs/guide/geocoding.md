# Offline geocoding in Romania

The standard backend image contains a read-only Romanian address index. It runs automatically. There is no API key, account or separate server to configure. With the default configuration, lookup stays on the server. An administrator can [enable external geocoding](hybrid-geocoding.md). The index covers Romania only. Check addresses outside Romania manually, especially when a place name also exists in Romania.

## What appears on the map

The worker uses the locality, street and street number. It ignores case, Romanian diacritics and common street prefixes. A single matching building or address point gives a house-level result. When the number is missing or unknown, the worker can use a rounded street estimate from multiple addresses or a locality centre. Neither estimate is a confirmed residence. Only house matches and manually confirmed positions appear in the exact layer.

Duplicate locality names and conflicting house coordinates require review. Missing coverage is expected. An address with no locality needs a correction first. Subsequent edits invalidate old coordinates. A manually confirmed pin is never reused for another person.

## Address review

Open “Calitatea adreselor” under “Secretariat” or from “Diagnostice și Unelte”. Reviewing individual records requires member access and full map access. Saving a correction also requires member editing permission. Use “Adresă” to correct the record, then “Verifică pe hartă” to select a building or enter decimal coordinates. Confirming a pin affects only the selected person.

The interactive editor loads map tiles from OpenStreetMap in the browser. The tile server receives the requested map area and normal browser request information. Names, member IDs and address fields are not sent to the tile server. If tiles cannot load, staff can still enter coordinates.

## How it runs

A migration queues current, active records. New addresses and changes join the same queue. One worker per database processes up to 100 groups at a time. Temporary failures retry after at least 1, 2, 4 and 8 minutes. The fifth failure stops retries. Pending work survives restarts.

To inspect progress without reading personal information, run these aggregate queries in PostgreSQL.

```sql
SELECT state, count(*) FROM geocoding_jobs GROUP BY state;
SELECT precision_level, count(*) FROM member_locations GROUP BY precision_level;
```

## Building from source

The release and source install scripts prepare the address index before building the backend image. Preparation downloads the public Romanian OpenStreetMap extract from Geofabrik with `curl` and uses Docker to generate the SQLite index. The backend image packages the resulting file and its license notice under `/app/geodata/`. See [the data notice](../../backend/geodata/NOTICE) for the source and license. Map data © OpenStreetMap contributors, ODbL 1.0.

Before building the image directly or starting the backend outside Docker, run this from the repository root with Docker and `curl` available.

```sh
bash backend/scripts/prepare-geodata.sh
```

Preparation reuses an existing `backend/geodata/romania.sqlite`. Remove that generated file before preparing a fresh index. Start a local backend from `backend/`. A build without a prepared index is suitable for CI and leaves geocoding jobs pending. Existing pins stay in place until the address is edited or reviewed.

## Community map

Open `/dashboard/community-map` with `view_community_map`. The aggregate view refreshes every ten seconds and shows only cells containing at least five distinct street addresses and five distinct positions. The basemap uses OpenStreetMap tiles. The browser needs internet access and requests tiles for the visible area.

Administrators have full map access. For other staff, such as secretaries and pastors, assign full community map access and member viewing to the appropriate roles in Access Management. Users with these grants can switch between people and estimated households. Only active members with house-level or manually confirmed positions appear. Select a cluster to zoom in or a pin to see its occupants. Changes to members and locations trigger a refresh through PostgreSQL notifications after commit.

Households are estimated from the address, block, entrance, apartment and pin. Family relationships do not determine household membership. Incomplete unit data or conflicting positions can produce separate entries marked for review. Check these addresses before relying on the household total.

Switch on the density layer to compare counts by colored cell. The legend uses fixed bands. With precise access, select a colored cell to open its matching households and member records. Street-level and locality-level estimates count as unplaced people and do not affect density. Aggregate viewers see the original thresholded cells in both modes.

With precise access, combine age, gender, membership type, locality and tag filters. The active directory includes registered members and adherents. A household counts once when at least one resident matches the selection. The unplaced total counts matching people. Demographic changes and tag assignments refresh open filtered views.

## Nearby members and church distance

From a precise member pin, open the nearby members view. The center person is excluded, and other residents at the same address can appear at zero distance. The church distance view uses a pin confirmed by a user who can manage settings and has full map access. Use the same view to move the pin if the church relocates.

Choose a radius between 500 m and 50 km from the presets. The map shows straight-line distances and distance rings. Only active people with house-level or confirmed coordinates enter the results, which are sorted by distance. The panel counts people omitted due to insufficient precision.

## Public church location

The signed-out homepage shows the address and locality from Church Settings. Open the church distance view and edit the church pin to preview its address and position. An administrator can use “Publică pinul” to show the map and directions on the homepage. Both use the confirmed building coordinates. Use “Ascunde pinul public” to remove the public map and directions while keeping the same internal reference for distances.

Changing the address or locality hides the public pin immediately. Open the editor again, verify the building, confirm the pin, and publish it when ready. Changes to the pin itself also require a new publication. The public endpoint returns only the building address, locality and published coordinates.
