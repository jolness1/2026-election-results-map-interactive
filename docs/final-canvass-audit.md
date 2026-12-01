# Final-canvass source update — December 1, 2026

**Current publication scope:** 2026 (default) and 2024 only. 2022 is archived outside the public build. Each published year retains its own precinct geometry and congressional portions; see [year-specific-geography.md](year-specific-geography.md). Earlier three-year counts below are historical audit evidence.

All election vote totals and candidate/choice labels now come exclusively from the newsroom-supplied files **`sources/final-results/{year}-general.csv`**. `metadata.json` records the user's final-canvass declaration and receipt date. The app labels all years **Final canvass**, rather than unofficial. No certification date is invented. Original CSV bytes remain unchanged; Git newline conversion is disabled for these files to preserve provenance hashes across platforms.

## Inspected source contracts

| Year | CSV columns | Total source rows | Published candidate/choice rows | Contests |
| --- | --- | ---: | ---: | ---: |
| 2022 | County ID, County, Precinct, Race Name, First Name, Last Name, Party, Votes | 18,663 | 8,029 | 8 |
| 2024 | County ID, CountyName, PrecinctName, Race Name, Area, Last Name, Party, Votes, Name On Ballot | 38,778 | 12,791 | 11 |
| 2026 | County ID, County, Precinct, Race, District, Candidate Last Name, Party, Votes, Full Name On Ballot | 23,754 | 11,948 | 9 |

Each row describes a candidate or ballot choice in a precinct/contest. All 56 counties are present in each file. The configured contest scope remains federal Senate/House, statewide ballot measures, Supreme Court and Public Service Commission; other source contests are explicitly inventoried with excluded row counts in validation.json. There is no 2022 Senate contest. House district eligibility in 2024/2026 comes from Area/District, not from candidate names or county alone. In 2022, the full race title supplies the congressional district.

County ID is an alphabetical SOS ID (not FIPS). Each ID is checked against its county name, then converted through the verified county lookup to FIPS for the join. Original ID strings, precinct labels, source candidate labels, record positions and integer vote counts are retained either in the normalized records/metadata or the untouched source CSV. No party, contest or candidate is inferred from a name. Party codes DEM/REP/LIB/IND/GRN map explicitly to their full affiliations. NON and trimmed NP are nonpartisan; NULL/empty ballot affiliations remain nonpartisan choices. Unexpected map parties fail.

The 2022 source lacks a full-name-on-ballot field; display names concatenate its First Name and Last Name fields. That intentionally changes six candidate labels from the previous snapshot (including JONATHAN LAMB, MATTHEW ROSENDALE, BILL D'ALTON and RANDALL PINOCCI). The literal choice codes `1For` and `2Against` display as **For** and **Against**, respectively. Explicit affirmative/negative color assignments retain the existing green/orange treatment. Nonpartisan candidate colors are explicitly assigned, including the corrected D'ALTON spelling. No votes are changed to normalize labels.

## Accuracy and reconciliation

All **32,768 published candidate/choice counts** are traced directly back to source CSV record numbers in automated tests, including unmatched precincts. Tests independently read the raw CSV fields and compare each candidate's exact integer votes, source label, precinct and county ID with published data. County and contest-wide sums conserve every supplied vote; no redistribution, imputation or rounding adjustment is performed. Genuine zeroes remain zero; malformed/missing counts, duplicate combinations, unknown counties/parties, ambiguous geometry aliases and unexpected mapped inventories fail the build.

**No separate final county/state total exports were supplied.** The displayed county/contest totals are sums of the final precinct rows. `validation.json` explicitly records `independentAggregateAvailable: false` and describes its reconciliation basis. Its per-candidate/county checks demonstrate conversion/conservation against the authoritative CSV, not independent confirmation against a second final tally. Earlier unofficial county/state exports are not used to overrule these final files or to claim final reconciliation.

No separate write-in category appears in the mapped contests. The app includes all supplied named candidate/choice rows, removes the earlier unsupported “excludes write-ins”/“write-ins absent” claims, and explains the supplied coverage in methodology/provenance. Candidate votes are not ballots cast, turnout or registration.

The reproducible migration comparison against prior commit `7317241` is in [final-canvass-comparison.json](final-canvass-comparison.json), generated with `node scripts/final-migration-report.mjs`. It checks all 32,768 prior/final candidate counts and finds **zero vote changes**, zero unmatched comparisons and ten changed contest/candidate-or-choice labels in 2022. Reviewed aliases are used only by that audit, never to replace source labels or votes in the map. 2024/2026 labels are unchanged.

## Geometry and joins

Geometry is independent of final vote status and is unchanged. The 2026 source uses the audited May 2026 MSL compilation; 2022/2024 use their separately audited notebook-era MSL attachments. County-qualified stable IDs preserve original precinct strings/leading zeroes; historical IDs also include the year. Existing explicit county-specific overrides are validated against the original geometry number/name. The pipeline does not invent numeric, fuzzy or statewide name-only matches.

| Year | Source precincts | Matched | Unmatched source precincts | Geometry without results |
| --- | ---: | ---: | ---: | ---: |
| 2022 | 663 | 663 | 0 | 3 original NA placeholders |
| 2024 | 727 | 727 | 0 | 0 |
| 2026 | 728 | 727 | 1 | 1 |

The unresolved 2026 case is **Carbon P 8 RED LODGE WARD 1**, conflicting with MSL's Ward 2 label. The final CSV confirms the votes and retains that source label; it does not establish a boundary correction. Its votes remain in county/contest-wide results and no precinct color is assigned. Pondera's rural Valier precinct reports voters in both congressional districts in all three years. It now uses verified precinct-by-district intersections: only the portion in the selected congressional district receives that district's lead color. Full details: [congressional-clipping.md](congressional-clipping.md). All unmatched, split, zero and incomplete cases are reported per year. The five legislative district conflicts from the earlier full-source audit remain historical evidence in the repository history/docs; legislative races are outside the current published scope and are not described as current mapped-race conflicts.

## Build and maintenance

```sh
npm run data:build
npm run data:validate
npm run data:spot-check
npm run test:unit
npm test
npm run build:plan
npm run deploy:plan -- --invalidate
```

The last command only prints a plan. No deployment is authorized or performed. All three years stage and validate before the local public/data directory is replaced. Failures leave the existing output intact. The builder requires no Python, network access or historical election-results checkout. It hashes each CSV, source declaration, processing modules and prepared geometry into provenance; source record positions support spot-checking. Identical inputs produce identical outputs.

The old live/workbook result builders and their package commands have been removed so they cannot overwrite final outputs. Earlier snapshots and audit documents remain reference evidence; they are not production vote inputs. Year-specific geometry preparation/audit tools remain useful and unchanged. See README for data update and editorial configuration details.

## Verification

All **41 unit/deployment checks** and **41 Playwright checks** passed after the conversion. Coverage includes raw source-record equality for every year, county/candidate conservation, leading-zero preservation, all three schemas, nonpartisan/ballot/independent cases, invalid votes/parties/duplicates, atomic failure handling and deterministic offline outputs, plus all existing map/race/year/mobile/keyboard/error/nested-path checks. Eleven 2026 editorial examples were regenerated after checking all 11,948 raw mapped-scope records. Desktop and mobile renders were inspected with local fixture basemaps; screenshots show the final-canvass status and new source labels. The local static plan build and 53-file read-only deployment plan passed. No deployment occurred.
