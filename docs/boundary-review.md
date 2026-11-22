# Resolving boundary-review flags

The flags mean the SOS contest district disagrees with a field in the MSL precinct boundary record. They do not mean the vote counts failed reconciliation. **Do not fix these by just changing a district number or removing the disabled flag.** First establish whether the district attribute is stale, the results use split precincts, or the polygon itself is wrong.

| Contest(s) disabled | County | Source precinct | Stable map ID | SOS district | MSL field |
| --- | --- | --- | --- | --- | --- |
| HD-27 and SD-14 | Hill | PRECINCT #14 | 30041-000014 | HD-27 / SD-14 | HOUSE 032 / SENATE 16 |
| HD-30 | Roosevelt | 02 BAINVILLE | 30085-000002 | HD-30 | HOUSE 029 |
| HD-30 | Roosevelt | 12 CULBERTSON | 30085-000012 | HD-30 | HOUSE 029 |
| HD-32 | Blaine | SOUTH BELKNAP 15 | 30005-000015 | HD-32 | HOUSE 031 |

## What to obtain

For Hill, Roosevelt and Blaine county election administrators, request the **November 3, 2026 precinct/district crosswalk and precinct-split GIS layer or official precinct map**, including precinct names/numbers and House/Senate assignments. Ask explicitly whether the listed precinct votes are whole-precinct totals or a district-specific portion. Save the written confirmation/map URL, date and applicable election. Compare with the actual SOS source rows and MSL polygon, not only its HOUSE/SENATE fields.

- If the polygon is correct and only its district attribute is stale, obtain confirmation that the **entire polygon** belongs to the reported district. Update the authoritative geometry input, or add a narrowly scoped, evidence-backed district-attribute override in preprocessing. The existing build intentionally has no undocumented bypass; such an override must retain the original attribute, corrected district, source and election date. Regenerate the GIS audit, data outputs and validation, then verify the contest becomes enabled.
- If the precinct crosses districts, obtain the official split polygons and the identifiers needed to match each portion's results. A whole-precinct polygon must not be assigned to one district just because it reports some votes there. Keep that location uncolored for the affected contest until a defensible split join exists.
- If the SOS assignment is wrong, correct the upstream election-data processing/source with supporting evidence. Regenerate from the corrected source commit. Do not move or scale votes locally to make geography agree.

After an approved correction, run the commands in README's geometry/data update sections, inspect `public/data/validation.json`, rerun unit/browser tests and compare the affected raw counts manually. Preserve evidence in `sources/geometry/` or a documented reference. The builder enables a contest automatically when its district conflicts have actually been resolved.

## Separate issues that are not the four disabled contests

**Carbon precinct 8:** SOS says `P 8 RED LODGE WARD 1`; MSL says `P 8 RED LODGE WARD 2`. Ask Carbon County whether these identify the same November 2026 precinct footprint, with the official map/crosswalk. If confirmed, add an explicit county-FIPS-scoped override to `sources/geometry/crosswalk-overrides.json` with that evidence. If boundaries differ, obtain the correct polygon. Until verified, the votes remain in county/state totals but the polygon stays uncolored.

**Pondera 35_VALIER RURAL:** the source reports both congressional districts. Ask for the official congressional precinct splits and corresponding result identifiers. The current card preserves 181 west / 34 east candidate votes; no congressional lead is assigned to the undivided polygon. Correct split geometry and a verified join are needed to map those portions.

**Lake County source coverage gap:** no precinct geometry is invented for the area missing from the official dataset. If an editorial conclusion depends on that area, ask MSL/the county to explain and supply any missing authoritative boundaries. Do not interpret an uncovered area as a zero-vote precinct.
