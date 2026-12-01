# Data audit — 22 November 2026

**Current source update — December 1, 2026:** All three years now use `sources/final-results/{year}-general.csv` as the authoritative final canvass. Earlier unofficial/workbook findings below describe the superseded inputs. See [final-canvass-audit.md](final-canvass-audit.md) for current schemas, status, counts, source checks and limits.

Repository: https://github.com/mtfreepress/sos-election-data-interface at `f265c997357082f30e3ca7dd680376c8bb19517d`, cloned read-only to a temporary directory. Snapshotted inputs and source manifest are retained in `sources/election/` for offline reproducibility. Processing code inspected: `process/election_results.py`, README, cleaned validation, original snapshot manifest and headers. The captured live SOS election is General Election, November 3, 2026.

## Actual schema

The requested `outputs/2026/general` has four CSVs, all aggregates, **no precinct geometry or precinct rows**:

| Filename | Columns / unit |
| --- | --- |
| 2026-general-statewide-vote-counts.csv | race,party,candidate,votes — candidate/choice total across relevant counties |
| 2026-general-legislative-vote-counts.csv | district,party,candidate,votes — district candidate total |
| 2026-statewide-general-by-party-vote.csv | race,total_general_votes,fraction_general_votes_to_gop,gop_votes,gop_candidate,dem_votes,dem_candidate — contest party summary |
| 2026-legislative-general-by-party-vote.csv | district,total_general_votes,fraction_general_votes_to_gop,gop_votes,gop_candidate,dem_votes,dem_candidate,daves_score_r_plus,Native — district summary with unrelated historical context |

Use accompanying `cleaned/2026/general/precinct-results.csv`: `election,type,race,key,county,precinct,party,candidate,votes`. One row is one candidate/choice in one contest in one precinct. 23,743 rows, 728 distinct county+precinct pairs, 56 counties. `key` is county-name plus precinct-name, not a FIPS identifier. Names and leading zeroes are strings. Counts are standardized nonnegative integers. Election is `2026-gen`; race keys include `us-senate`, `us-house-west/east`, `HD-1`, `SD-1`, `supreme-court-4`, `ci-132`, `ci-133`, `i-194`, PSC and judicial retention keys. Type counts: statewide 6,124; ballot 4,368; judicial 2,483; legislative 1,958; unmapped 8,810. `docs/input-summary.json` contains the full inventory, geographic coverage and representative actual records.

`county-results.csv`: `election,type,race,race_name,key,county,precinct,party,candidate,votes`. Precinct is empty, county and key identify the county. It supplies independent county totals and full contest labels for federal, PSC, legislative, state judicial and statewide questions. Do not use party-summary columns as candidate results.

Parties are full strings, including Republican, Democrat, Libertarian, Independent, Non-Partisan and empty for ballot choices. Unexpected source party values occur in unmapped local contests; those contests require review and are excluded. Candidate identity is contest-specific, derived deterministically from exact candidate+party text, not a name-based partisan guess. No 2026 governor/president election is invented.

## Status, coverage and limitations

Snapshot `sos-data/2026/general/2026-11-20-live`, processed `2026-11-20T21:02:37.420031+00:00`. Source headers say **unofficial**, 727 of 728 reporting with 1 partially reported. Upstream reports 56 county exports, complete available precinct coverage, no download failures/missing exports, 283 candidate totals reconciled, no unreconciled candidate totals. Complete export coverage does not mean certified results or all precincts fully reported. Write-ins are not reported by the live site and must be obtained separately.

No registration, ballots-cast, turnout or voting-method fields in these CSVs. Do not label total candidate votes as turnout. Absentee/early are not separate categories in the normalized input; county precinct sums are compared with county exports, never redistributed. Publication-level per-precinct reporting status is absent. Source-header statewide reporting completeness cannot be assigned to an individual precinct.

Local/unmapped contests may cover only parts of a precinct or have unreviewed jurisdiction semantics. Exclude them from the choropleth. Judicial retention/ballot yes-no choices must use explicit green/orange configuration. Contested nonpartisan candidates use explicit per-contest purple/orange configuration, never fabricated parties. Current MSL legislative attributes must be checked against source race eligibility; mismatches remain uncolored and reported.

## Proposed normalized contract

- `precincts.geojson`: WGS84 Polygon/MultiPolygon, feature id `30` + 3-digit county FIPS + `-` + exact original NUMBER. Preserve NUMBER, NAME, SOSPRECINCT, ID_UK, source dates and source identifiers.
- `races.json`: stable source race id, full name, source type, district/jurisdiction, explicit choice IDs/labels/parties/palette keys, suitability/caveats, result URL. Canonical candidate metadata lives here.
- `results/<race>.json`: keyed precinct records containing all supplied candidate counts, totalCandidateVotes and completeness. Separate county records from authoritative export. Missing candidates are not zero-filled.
- `provenance.json`: immutable source commit/paths/hashes, capture processing date, script version, geometry service/vintage/retrieval, status and limitations.
- `validation.json`: source and mapped reconciliation separately, unmatched and ambiguous records, overrides, zero totals, district conflicts and county coverage. Unmatched counts retained in source totals, never silently dropped from reconciliation.

Build accepts either actual cleaned directory or outputs directory with its repository-relative cleaned sibling. Offline committed source snapshots are the default. Identical inputs yield byte-identical outputs, using the source processing timestamp rather than a wall-clock timestamp. Processing execution time belongs in console logs, not deterministic artifacts.

Final reconciliation: 146 recognized contests (281 canonical candidate/choice entries), with 142 enabled and HD-27, HD-30, HD-32 and SD-14 disabled for five source/boundary conflicts. All 1,385 candidate/county comparisons and 14,933 recognized raw candidate records reconcile exactly. Of 728 source precinct identifiers, 727 match; Carbon precinct 8 is unmatched. Eighty-three explicit alias overrides, no ambiguous/duplicate matches, nine all-zero records in Flathead 56, and one precinct reporting in both congressional districts are enumerated in the published validation. All normalized counts—including unmatched and disabled data—are retained for review. Full inventory: `docs/input-summary.json`.

Publication update (November 25): the full audit above is preserved, while the production index/results directory now includes only nine editorially requested contests (23 canonical choices). `sources/election/editorial.json` controls inclusion/order and display labels. `validation.json` retains all 146 reconciliations and lists the nine published/137 excluded IDs. The 11,948 raw candidate records belonging to the published contests pass independent count checks. Excluding contests changes no retained vote totals or geographic joins.

## Historical source extension

2022/2024 have been inspected separately and imported from the archived county workbooks, which include requested races omitted by the old cleaned CSVs. Do not apply the 2026 schema or geography to those years. See [historical-data-audit.md](historical-data-audit.md) for the exact source commit, schemas, 20,820 raw candidate checks, per-year race inventories, crosswalk and reconciliation limitations.
