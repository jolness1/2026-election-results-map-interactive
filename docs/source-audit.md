# Source audit — 22 November 2026

## Evidence and local architecture

Audited base commit `39c13aa83a917430d9017722415d46c466885eed`. Read package/Vite configuration, HTML, main/map/data/style modules, map buttons, gallery/profile metadata, public data, Playwright fixtures/server, build/deploy scripts, target, README and Newspack example. No applicable AGENTS.md found.

| Component | Migration |
| --- | --- |
| Vite relative `base: './'`, native modules, Mapbox GL JS | Reuse |
| Playwright local style interception, nested static server, one-map convention | Reuse and extend for elections |
| Coordinate/closed polygon validation; bounded tooltip positioning; reduced-motion fitBounds; resize observer | Preserve useful patterns |
| Focus restoration, native buttons, live announcements, error notices | Preserve and adapt |
| Profile buttons, collision chooser, gallery/lightbox, people/captions/photo importers, route/reservation profile data | Delete from application; remove published photos and pipeline assets |
| County dataset | Existing public file has only three counties; replace with statewide authoritative dataset |
| Build receipt, hash verification, MIME allowlist, entry document last, plan default | Reuse; eliminate pipeline-specific paths, reject old prefix |
| Raw route/photo inputs and old release archives | Historical source only, outside public; not release inputs |

## Notebook implementation

Downloaded public compiled module from https://api.observablehq.com/d/b19fe54876802441.js?v=3 (revision 2618). Reference saved as `sources/notebook/2024-compiled.js`, with its embedded public reference token redacted. It is evidence only, never imported by the app. Also downloaded the inherited 2022 notebook's public compiled module. Actual legacy notebook opened in Chromium at 1200 and 390px; screenshots retained. It renders the map and controls, with significant phone overflow/clipping. Separate screenshot attempts sometimes loaded before Observable finished executing; use completed screenshots, not empty attempts.

| Feature | Evidence (2024 source lines/cell) | Classification |
| --- | --- | --- |
| Mapbox GL 2.10, Light v10, default Mercator, pan/zoom, navigation, no rotation | `_interactiveMap` 103–289; `_mapboxgl` 1302 | Required; retain modern installed Mapbox |
| Montana fit bounds [-116.2,44.1] to [-103.8,49.2], 600px desktop / 400px mobile map | 103–139 | Preserve composition; improve responsive bounds/minimum zoom (original mobile clips geography) |
| Precinct fill always visible; county fill opacity 0.0000001 | 149–173 | Required: no county choropleth substitution |
| County hover below zoom 6 desktop / 4.5 mobile; precinct hover above | 228–284 | Preserve useful county summary; improve reliable precinct access at all zooms and touch |
| White county lines, gold reservation lines #e6ab02, gray state line, dark selected contest border | 175–201 | Required |
| Category radio then race radio, federal / Senate default | 292–314, `_races` 456–603 | Required semantics; grouped native selector/search is appropriate for expanded 2026 inventory |
| 17 races: Senate, two House, governor, SOS, AG, OPI, auditor, two Supreme Court, court clerk, PSC 2/3/4, CI126/127/128 | `_races` | Old candidates/races no longer relevant; use actual 2026 inventory |
| Precinct TopoJSON attachment `2024-voting-precincts.topojson`, object VotingPrecincts | 674–844; attachment URL 1390 | Lineage reference; not valid automatically for 2026 |
| County+precinct text matching, broad substitutions and 75+ exceptions | `_precincts`, 674–784 | Improve: county FIPS + original precinct number stable keys, explicit crosswalk, no silent fuzzy merges |
| Winner minus runner-up divided by ALL candidate votes | source result attachment; historical nesting script 30–57; `_countyAggregation` | Required; verify against attached records in pipeline tests |
| Six bins with thresholds .05/.10/.20/.30/.50, 60% fill opacity | `_voteMarginScales` 1216–1233, `_voteMarginFill` 1271–1292 | Required; exact arrays in election/colors.js |
| Legend: “Percentage points in precinct-level victory margin”, 5%+, 10%+, 20%+, 30%+, 50%+; candidate rows and statewide shares | `_legend` 386–450, `_mobileLegend` 316–384 | Required; improve omitted first-bin label and explicit missing/tie/zero keys |
| D blue, R red, I green, NP1 purple / NP2 orange, Yes green / No orange; L grayscale and G green arrays exist but are omitted from map match expression | 1216–1292 | Preserve palettes; fix omitted L/G winners |
| Hover: county/precinct, race, winner, raw margin, percent margin, all candidates with votes and rounded shares | `_makeTooltip` 1158–1209 | Required; improve persistent tap card and keyboard alternative |
| No click selection handler | `_interactiveMap` | Improve with click/touch selection, dismiss, race-aware card |
| Zero totals excluded, Flathead 56 special gray exception / wilderness message; other missing hidden | 158–160, 798, 1168 | Improve: distinguish missing, no contest, zero, tie; do not infer wilderness status for 2026 |
| Tie case mismatch (`Tie` vs `tie`); fallback #ddd | 807–815, 1276 | Fix with explicit consistent tie state |
| Congressional/PSC district border; Pondera split precinct note | 95, `_usHouseDistricts`, `_pscDistricts` | Preserve relevant district border; flag split-precinct limitations |
| Title, zoom instruction, unofficial status with date, SOS attribution | 83–97 | Required with 2026 metadata |
| Intro cell says 2022; duplicate race type keys; county winner party bug | 7, `_races`, `_countyResults` | No longer relevant / fix |

## Checkpoint and checklist

- [x] Source implementation and rendered desktop/mobile reference inspected.
- [x] Actual 2026 precinct records located in cleaned/, not the requested aggregate outputs/ directory.
- [x] Current MSL geometry identified; same field/ID_UK lineage, 728 versus original 727 polygons.
- [ ] Complete geometry validity, crosswalk and district eligibility checks before enabling contests.
- [ ] Preserve metric, thresholds, palette/opacity and outlines; document deliberate interaction improvements.
- [ ] Reconcile all normalized counts including unmatched records; never redistribute.
- [ ] Browser, responsive, keyboard, nested build and deployment regression verification.

Editorial review: nonpartisan candidate color assignment for new candidates; ambiguous Carbon ward label; geometry district attributes can lag current districts; unofficial/write-in limitations. Publication requires those caveats to remain visible.

Direct attachment verification: all 9,845 positive, multi-candidate precinct/contest records in `nested-precinct-results-2024@7.json` agree exactly with the all-candidate leader/runner-up formula **after the source’s five-decimal rounding**. The replacement retains full precision for calculations, an intentional numerical improvement. Comparing both conventions for every actual 2026 record found **zero color-bin changes** (also zero in the original attachment). Display rounding is tested separately; details are in `docs/notebook-metric-verification.json`.

Migration checklist completed: static build, source contract/joins, explicit metric/palettes, reader UI, responsive/touch/keyboard access, independent raw-count checks, GIS validity/coverage report, nested production rendering and deployment prefix regression tests. Remaining editorial/release items are recorded in the handoff: unresolved Carbon/district boundaries, nonpartisan color approval, production token, destination approval and actual host framing/CSP verification. No publication has been performed.

Subsequent editorial request: Independent and Libertarian palettes were deliberately changed to purple/gold (#6e5cb6 / #d8a627), reservation outlines to dashed teal with white casing, and sidebar summaries expanded to county/statewide. See `docs/interface-updates.md`; these approved changes supersede the original palette-preservation checklist for those categories.
