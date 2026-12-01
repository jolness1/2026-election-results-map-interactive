# Historical comparison — November 25, 2026

**Current publication scope:** 2026 (default) and 2024 only. 2022 is archived outside the public build. Each published year retains its own precinct geometry and congressional portions; see [year-specific-geography.md](year-specific-geography.md). Earlier three-year counts below are historical audit evidence.

**Current source update — December 1, 2026:** All three years now use `sources/final-results/{year}-general.csv` as the authoritative final canvass. Earlier unofficial/workbook findings below describe the superseded inputs. See [final-canvass-audit.md](final-canvass-audit.md) for current schemas, status, counts, source checks and limits.

The optional year selector adds **2024 and 2022** to the existing 2026 map. It compares election snapshots, not calculated precinct swings. No deployment occurred.

## Source inspection and reproducibility

Read the local `mtfreepress/sos-election-data-interface` checkout at **`113a0dc120a5a25cd343afa95cc5b9a057075627`**. The relevant working-tree files were clean. The upstream historical scripts and actual workbook cells were inspected before importing. The existing 2026 source snapshot remains pinned to its previously documented commit; it was not replaced by a historical import.

- `cleaned/2022/general/precinct-results.csv`: 7,653 candidate/precinct rows, eight columns (`election,race,key,county,precinct,party,candidate,votes`). Only six contests; commission contests omitted. Every election value erroneously says `2023-gen`. The upstream 2022 parsing script itself supplies that typo. The actual workbooks explicitly say **2022 Unofficial General Election Results**.
- `outputs/2022/general/nested-precinct-results-2022.json`: nested version of that incomplete race inventory; excludes zero-total records and stores rounded margins. Not used as normalized input.
- `cleaned/2024/general/precinct-results.csv`: 12,551 rows, adds `type`; includes president, Senate, House, governor and legislative races, but omits the requested court, ballot and commission races. `process/2024/parse-2024-precinct-results-by-county-files.py` hardcodes that subset.
- `outputs/2024/general/2024-general-statewide-vote-counts.csv`: `race,party,candidate,votes`; used as an additional independent aggregate check where present. It omits ballot measures and has the source label typo `Supeme Court Chief Justice`.
- **Chosen inputs:** all 56 archived county workbooks under `sos-data/<year>/general/precinct-results-by-county/CTYALL Results(n).xlsx`. The 2022 filenames use county indices 1–56; 2024 uses 0–55, matching the upstream scripts' alphabetical county lookup. Full titles inside the sheets identify contests; numeric/truncated sheet IDs are not assumed.

`python3 scripts/import-historical-data.py --repo ../sos-election-data-interface` reads ZIP/XML with Python's standard library. It validates the election/status header, recognizes only the requested contest categories, preserves each original precinct label and every candidate/choice count (including zero), and captures independent county `TOTALS` rows. It rejects malformed/missing counts, rather than converting them to zero. Workbooks, full source paths and SHA-256 hashes are referenced in the committed compressed snapshots `sources/history/<year>/workbooks.json.gz`. Source download strings are retained verbatim; no timezone or certification is inferred.

`npm run data:build` builds all years from committed inputs without network/Python and validates every year before replacing the local data directory. Each historical year has its own `races.json`, `results/<race>.json`, `precincts.geojson`, `crosswalk.json`, `validation.json` and `provenance.json` under `public/data/history/<year>/`. The root `years.json` configures the optional menu. Candidate metadata is canonical in that year's race index; results use the same normalized schema/calculations as 2026. All outputs are deterministic.

## Inventory and reconciliation

| Item | 2022 | 2024 |
| --- | ---: | ---: |
| Published contests | 8 | 11 |
| Raw candidate/precinct rows imported | 8,029 | 12,791 |
| County contest sheets | 307 | 424 |
| Source precincts | 663 | 727 |
| Geometry features | 666 | 727 |
| Matched source precincts | 663 | 727 |
| Unmatched / ambiguous source precincts | 0 / 0 | 0 / 0 |
| Geometry without source results | 3 no-election placeholders | 0 |
| Exact candidate/county TOTALS checks | 690 | 976 |
| Additional exact statewide candidate checks | Not available | 19 |
| Count discrepancies | 0 | 0 |

2022 menu: U.S. House 1 and 2; Constitutional Amendment 48; Legislative Referendum 131; Supreme Court Justice #1 and #2; Public Service Commission 1 and 5. **There is no Senate race in the 2022 election.** Default: U.S. House 1.

2024 menu: U.S. Senate; U.S. House 1 and 2; CI-126, CI-127, CI-128; Supreme Court Justice #3 and Chief Justice; Public Service Commission 2, 3 and 4. Default: U.S. Senate.

All precinct sums exactly reconcile to the independent county workbook TOTALS for every candidate/choice. The 2024 aggregate CSV independently verifies Senate, both House districts, all three commission contests and both court contests (19 candidate totals). Ballot measures are checked against county TOTALS because the aggregate CSV lacks them. The source snapshot has no standalone 2022 statewide export for these contests; **county checks are not described as statewide certification**. No vote redistribution, rounding adjustment, or replacement count was performed. As an additional independent parser check, all 7,653 overlapping 2022 cleaned-CSV records and all 4,709 overlapping 2024 Senate/House records exactly match the workbook import (zero differences).

Every one of the **20,820** imported raw candidate records is independently compared with published normalized votes in the unit tests. Calculations retain unrounded counts/shares and the same all-candidate leader-minus-runner-up denominator, thresholds and colors as the current map. Nonpartisan candidate palettes follow the original notebook's explicit assignments. Independent/Libertarian colors use the newsroom's current purple/gold ramps across all three years.

## Geographic lineage and validation

Each historic map uses its own original notebook attachment, copied locally as gzipped TopoJSON with exact public URL, attachment name and SHA-256 in `sources/history/<year>/geometry-source.json`:

- 2022: `mt-2022-voting-precincts-2022@1.topojson`, object `precincts`, 666 features.
- 2024: `2024-voting-precincts.topojson`, object `VotingPrecincts`, 727 features.

Both are MSL county-supplied precinct compilations in WGS84 longitude/latitude, with the original NUMBER, COUNTY, COUNTYFP20, ID_UK, source and update attributes retained. Their notebook use establishes election-year lineage, not a legal boundary survey. The underlying MSL source/usage terms are documented in `sources/geometry/README.md`; attribution remains visible. Historical attachments are build-time evidence only: there are **no Observable runtime requests**.

The independent GEOS audit initially found 12 invalid source features in 2022 and 24 in 2024, largely self-intersecting rings and degenerate spikes from original TopoJSON quantization. `prepare-history-geometry.py` applies GEOS `make_valid` only to invalid features, retaining all polygonal parts and removing only zero-area linework. Every source feature remains. No simplification, snapping, gap filling or assignment of overlaps is performed. `audit-history-geometry.py` checks every output is valid/nonempty and its footprint equals the original's valid polygonal footprint. Raw Hausdorff distances in the reports include discarded dangling lines (one 2024 spur is about 28 km long but has zero area); those are not moved precinct areas. Original raw attachments remain available for review. Audit receipts pin exact prepared hashes; the build fails if stale.

Joins use county FIPS plus the source precinct label. Persistent published IDs additionally include the election year and original precinct NUMBER, retaining leading zeroes. Unique county-scoped NAME/SOSPRECINC matches normalize only punctuation, whitespace and `&`/`AND`. Six 2022 exceptions reproduce the original Custer school suffix and Missoula Senior Center abbreviation fixes. The 179 explicit 2024 aliases reproduce the historical notebook's county-specific crosswalk, covering numbering/abbreviations and district annotations. They are enumerated with geometry numbers/names, source labels and reasons in the year-specific override files; there is no fuzzy statewide name match or silent numeric fallback. Any duplicate/ambiguous alias or two source precincts matching one polygon fails the build.

The three 2022 unmatched geometry placeholders are Lake `NA` and two Flathead `NA` shapes, which have no source result rows. The two Flathead placeholder numbers coincide; they remain **separate features**, with deterministic source-order suffixes and no invented votes. County FIPS for those shapes comes from their county label (the original field is null). These do not represent unmatched source votes.

Congressional source rows are checked for precincts appearing in both districts. Those records retain their district-specific votes but have no lead fill on the undivided precinct polygon, following the 2026 treatment. The exact list is in each validation artifact. Historical commission/congress district outline layers are omitted because the current outline inputs are not verified for every earlier year. Current county, state and reservation context remains, with source provenance in the root data files; it is not presented as historical voting eligibility.

## Comparison behavior and limitations

The dropdown preserves an identical contest ID when available. If not, it selects the new year's default and explains the fallback; ballot issues, court seats and commission districts are not conflated across years. The selected county and geographic camera remain. A selected precinct becomes its county on switching years; the UI does not imply that similar precinct numbers have identical boundaries. **County totals are the recommended consistent geography for trend checks.** This is not a precinct swing map or a side-by-side comparison tool.

The selector, legend, details, source-status line, methodology and provenance/report links all update for the active year. Earlier in-flight requests cannot overwrite a later selection, cache namespaces separate years, and counts disappear during loading/error states. Historical data loads only on demand; one map instance remains throughout. If a year fails to load, its old counts are not shown as the new year, and selecting it again can retry.

`enableYearComparison: false` in `src/config.js` removes the optional year menu and comparison note for the final publication. It leaves the default 2026 map and avoids historical data requests. Historical source/audit files can remain for newsroom reference.

## Verification

All **38 unit/deployment checks** and **41 Playwright checks** passed. They cover all original behavior plus year-specific counts/geometry, preserving county/camera, unavailable-contest fallback, per-year caches, rapid/out-of-order requests, data-error retry, historical ballot/court/commission colors, no historical requests on initial load, and historical assets at the nested production path. The independent GEOS audits pass for all 1,393 historic geometry features. The local static plan build and read-only deployment plan passed; no upload occurred. Desktop and 390px phone renders were inspected: [2024 desktop](screenshots/comparison-2024-desktop.png), [2022 mobile](screenshots/comparison-2022-mobile.png). Screenshots use the local fixture basemap to avoid live-token/billable dependencies.
