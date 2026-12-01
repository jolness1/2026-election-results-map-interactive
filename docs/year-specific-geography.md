# Published years and precinct geometry

The reader now chooses only **2026 (default)** or **2024**. The publication contract is `sources/final-results/publication.json`. All result counts still come from the corresponding final canvass CSV. 2022 inputs and original audit evidence remain archived, but its index entry, results and geometry are omitted from the production build. The uploader also rejects 2022 data even if someone adds it to a release inventory. No existing cloud objects are deleted by the release script.

## Correct geometry for each year

| Selected year | Geographic input | Features | Result precincts matched |
| --- | --- | ---: | ---: |
| 2024 | `sources/history/2024/precincts.geojson` — audited geometry from the original 2024 notebook's MSL attachment | 727 | 727/727 |
| 2026 | `sources/geometry/prepared/precincts.geojson` — audited May 2026 MSL compilation | 728 | 727/728 |

The two inputs were already held separately; this revision verifies that they are meaningfully different and continues loading the appropriate one when the year changes. 2024 is published as `public/data/history/2024/precincts.geojson`; 2026 remains at `public/data/precincts.geojson`. Every published polygon's coordinates are tested against that year's prepared input. Source URLs, original files, repairs/simplification and hashes remain in each source/audit/provenance record. This uses the original 2024 map's geometry lineage, not a retrospective assignment of 2026 polygons to 2024 votes.

The same Mapbox instance swaps geography and results when the reader changes year, preserves camera/county selection, and clears a precinct selection to its county. Precinct numbers are not assumed to identify unchanged areas across elections. Both years load their own independently clipped rural Valier congressional portions. County totals are the recommended consistent geographic unit for trend checks.

## Reproducible comparison

Run the optional GIS audit with the pinned environment described in README:

```sh
/tmp/mtfp-geometry-tools/bin/python scripts/compare-precinct-years.py
```

The machine-readable result is `docs/precinct-2024-2026-comparison.json`, with both exact input hashes. It pairs source lineage by county FIPS plus MSL ID_UK, disambiguating the duplicated Richland 17/23 ID_UK using their original precinct numbers. A plain ID_UK-only join would silently lose one of these features; a number-only comparison would confuse renumbering with boundary changes.

Findings:

- All 727 2024 source features have counterparts in 2026; 2026 additionally contains **Lincoln County TOWN OF REXFORD 3**.
- 137 common source features have changed name labels; some original precinct numbers also changed. A name/number change alone does not prove a geographic boundary change.
- 28 common features have more than 0.01 km² of geometric difference outside a 100m corridor around the other year's polygon. The larger examples include Chouteau's Geraldine 3 and Highwood 6, and Powder River precincts 11 and 3. These differences are substantially larger than the documented few-meter TopoJSON quantization and 10m display simplification.

The 100m/0.01 km² thresholds are **diagnostic review filters**, not legal definitions or an exhaustive certification of boundary amendments. Differences can include source corrections or digitization changes. They are never used to modify a polygon, merge precincts, redistribute votes or compute precinct swings. The comparison supports keeping the year-specific inputs separate. The unresolved 2026 Carbon precinct 8 ward mismatch remains explicitly unmatched; changing the year menu does not resolve it.

## Verification

All **48 unit/deployment checks and 48 browser checks** passed. They cover the two-option selector/default, absence of published 2022 assets, exact per-year polygon coordinates/hashes, 24,739 published raw candidate/choice counts, year-specific congressional portions, race/year camera retention, mobile and nested-path rendering, error recovery and panning limits. One rendered-feature assertion was updated to wait for Mapbox's asynchronous filter render instead of querying before it completed. The 2024 phone render was inspected and saved as `docs/screenshots/comparison-2024-mobile.png`. The local static build and 42-file read-only deployment plan passed. No deployment or remote deletion occurred.
