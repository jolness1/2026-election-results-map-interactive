# Rural Valier congressional portions

The split precinct is rendered as two independently selectable district portions, with only the portion for the selected House contest visible/eligible. Votes come directly from that district's final canvass record, regardless of whether the two portions elect candidates from the same party. No votes are split by area, population or major-party share. Statewide contests retain the original complete precinct.

## Boundary evidence

The original MSL congressional response in `sources/geometry/districts-original.geojson.gz` identifies both districts as adopted November 12, 2021, with Montana Legislative Services Division as source. The [Districting and Apportionment Commission](https://mtredistricting.gov/congressional-maps/) explicitly lists these as the **2022–2030 election boundaries**. [MSL's metadata](https://mslservices.mt.gov/geographic_information/data/datalist/datalist_Details.aspx?did=%7B5ea8a756-ac11-46a5-88a4-f9e451ff418e%7D) confirms their adoption and Census-block lineage. This verifies the congressional boundary for all three displayed years; it does not assert historical validity of today's commission districts.

Each year uses its own already-audited precinct polygon, selected by county FIPS **073** plus original precinct number **000035**, not by a statewide name match. Original precinct geometry and result IDs remain unchanged. 2022 retains its different, substantially larger precinct boundary.

## Reproducible preparation

`scripts/prepare-congressional-parts.py` uses the project's pinned Shapely/GEOS and PROJ tools to intersect the prepared election-year precinct with each **unsimplified** adopted congressional polygon in WGS84. The operation retains polygon holes and multipart components. No simplifying, buffering, snapping, gap filling or manual drawing is performed. Measurements/containment checks use EPSG:6514.

| Year | House 1 portion, km² | House 2 portion, km² |
| --- | ---: | ---: |
| 2022 | 790.699 | 722.384 |
| 2024 | 738.517 | 176.316 |
| 2026 | 738.573 | 176.322 |

For every year, both portions are valid/nonempty, their union covers the full original precinct, and their overlap and area outside the assigned precinct/district are **zero** in the audit. These areas are diagnostic geometry measurements, never vote weights.

Committed prepared features are `sources/geometry/prepared/congressional-parts-<year>.geojson`, with stable IDs `<parent-precinct-id>-cd1` and `-cd2`. They contain geometry and parent/district/year identifiers, **no vote counts**. `sources/geometry/congressional-parts-audit.json` records exact original district, precinct, output and processing-script SHA-256 hashes, authority links, areas, coverage/overlap/containment results and representative interior coordinates. The Node data builder rejects stale/failed clipping audits or invalid parent/district joins.

Public copies live alongside each year's precinct data as `congressional-parts.geojson`. The relevant House index entries configure this relative path. Split result records reference their matching `districtPartId`; runtime/build validation rejects a part belonging to another parent, district or election year. The original parent result still contains its supplied district-specific counts exactly once, and county/contest totals are unchanged. New/unverified splits without validated parts keep the prior explicit gray treatment.

To regenerate with a reviewed geometry change:

```sh
python3 -m venv /tmp/mtfp-geometry-tools
/tmp/mtfp-geometry-tools/bin/python -m pip install -r requirements-geometry.txt
/tmp/mtfp-geometry-tools/bin/python scripts/prepare-congressional-parts.py
npm run data:build
npm run data:validate
npm run data:spot-check
npm run test:unit
npm test
```

Ordinary data and site builds use the committed features and need no Python or network request to a geometry service.

## Rendering and reader behavior

One Mapbox instance remains. The extra geometry loads only with a House race and caches once per election year. A small separate geographic source draws the selected portion using normal feature-state candidate colors. The whole split precinct's base fill becomes the existing no-contest white; other precinct fills still update with feature state. Switching House 1/2 changes only the part filter and colors, without resending all statewide precinct geometry or moving the camera. Earlier requests cannot overwrite the selected race/year.

Hover/click/keyboard hit testing uses the visible portion and maps back to the original parent result ID. The opposite portion has no selectable result for the current district, so it cannot expose the wrong voters' counts. Hover/selected black outlines and tooltip placement follow the visible clipped geometry. Selection survives race changes: its outline moves to the new district portion, then returns to the whole precinct for statewide contests. Details explicitly say **Congressional District 1/2 portion only**. Incomplete, missing, tied and zero results retain their distinct treatments.

Malformed/missing clipping data produces a useful error, clears stale results and allows another contest/retry. It never falls back to coloring the whole split precinct as if the location were verified. Source geometry and counts remain separate. The page still works at a nested relative URL and contains no geometry-service/Observable runtime dependency. Deployment remains plan-only; the allowlist admits only the known new static geometry filename under the existing dedicated election prefix.

## Verification

The complete suite passed **46 unit/deployment checks and 46 browser checks**, including opposite-party leaders, zero/tie/incomplete results, correct parent/district/year joins, exact final-row count preservation, active/inactive portion hit testing, clipped hover/selection bounds, statewide restoration, per-year caching and malformed-geometry recovery. Two focused interaction/mobile checks also passed after shortening the scope note. Desktop House 1/2 and 390px phone renders were inspected: [House 1](screenshots/valier-district-1.png), [House 2](screenshots/valier-district-2.png), [phone](screenshots/valier-district-2-mobile.png). The local static build and 56-file read-only deployment plan passed; no deployment occurred.
