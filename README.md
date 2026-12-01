# Montana 2026 precinct election map

A standalone static newsroom graphic using Vite, Mapbox GL JS and native JavaScript modules. Actual 2026 and 2024 general-election counts, year-specific precinct geography and per-contest results ship locally. There is one map instance, no Observable runtime, backend, geocoder or live election-data dependency.

The authoritative results are the newsroom-supplied **final canvass CSVs** in `sources/final-results/{year}-general.csv` for 2024 and 2026. The 2022 source files remain archived but are not published. The pipeline uses only these files for votes and candidate/choice labels; earlier live/archived results remain reference material. File checksums, source-row references and the newsroom's final-status declaration are recorded in each year's provenance. No separate write-in category or independent final county/state aggregate export was supplied; all supplied candidate/choice rows are included, and county/contest totals are derived sums.

Of 728 source precincts in 2026, 727 match geometry. Carbon precinct 8 remains unmatched because its ward label conflicts with the boundary source; its votes remain in county/contest totals. All 727 source precincts in 2024 match its year-specific geometry. Pondera's rural Valier precinct is clipped to the selected congressional district and colored using only that district's results. See [final-canvass audit](docs/final-canvass-audit.md), [methodology](docs/methodology.md) and [editorial checks](docs/editorial-spot-checks.md).

The app starts in 2026 with a nine-contest selector and an optional election-year dropdown. There is no masthead, search or geographic dropdown. The sidebar shows Montana totals until a county or precinct is chosen. Clicking or tapping pins county/precinct results; hover shows other areas only in the tooltip. Reset map clears selections and restores the opening view while retaining the year and contest. Independent/Libertarian ramps use the newsroom's purple/gold bases, with dashed teal reservation outlines. See [interface/performance changes](docs/interface-updates.md) and [how to resolve boundary review](docs/boundary-review.md).

## Local setup

Node.js 22.12+ is required. Browser testing needs Chromium; install it if not already available.

```sh
npm install
cp .env.example .env.local
# Add your public Mapbox token to .env.local as VITE_MAPBOX_TOKEN=pk.…
npm run dev
```

Open the URL printed by Vite. Restart Vite after changing the token. Public browser tokens are exposed in the built client by design; restrict the production token to approved URLs. Never commit a real token. Without a token the app shows a clear configuration message and retains statewide/contest-wide text results in the sidebar.

## Reproduce and update data

Committed offline snapshots, original boundary responses, crosswalk overrides and processed outputs make builds reproducible without network access.

```sh
npm run data:build
npm run data:validate
npm run data:spot-check
npm run test:unit
npx playwright install chromium  # once, if needed
npm test
npm run build
npm run preview
```

To update the authoritative data, replace the relevant CSV in `sources/final-results/` with a reviewed final canvass file. Keep the original columns and exact counts; update `metadata.json` to record its authority/receipt date without inventing a certification date. Then run:

```sh
npm run data:build
npm run data:validate
npm run data:spot-check
npm run test:unit
npm test
npm run build
```

The final CSV schemas are explicitly configured in `scripts/final-results-lib.mjs`. County IDs in the CSVs are SOS alphabetical IDs, **not FIPS**; the importer verifies ID/name agreement against the county lookup. It rejects invalid counts, duplicate candidate/contest/precinct rows, unexpected schemas, unknown parties, ambiguous joins and unexpected mapped contests. It preserves legitimate zeroes, leading zeroes and raw source labels. The archived 2022 parser remains available for reference but is not a production input.

Review every year's `validation.json`, `crosswalk.json` and `provenance.json` for missing geometry, splits, vote conservation and source hashes. Conservation checks compare every published candidate count with the supplied precinct CSV; these are **not independent county/state reconciliation**. A final vote file does not authorize changing a geographic crosswalk. Obtain boundary evidence before resolving Carbon precinct 8.

All years are staged and validated before replacing `public/data/`. A failure leaves the prior output intact. Identical inputs produce byte-identical data outputs. Review in an alternate directory with `npm run data:build -- --out /tmp/election-data-review`. `--input` accepts an alternate directory containing the 2024 and 2026 final CSVs plus the same metadata declaration. Commit the authoritative CSVs and regenerated outputs together. Old workbook/live-result conversion commands were removed to prevent overwriting the final data.

## Optional 2024 comparison

The published scope is recorded in `sources/final-results/publication.json`: 2026 by default, with 2024 as the only comparison year. The 2022 selector option, result files and geometry have been removed from production output; original source/audit files remain outside `public/`.

The year dropdown switches the same map between 2026 (default, 9 contests) and 2024 (11). It keeps the contest when available, otherwise uses that year's default and explains the fallback. Each year includes only the requested federal, ballot-measure, Supreme Court and Public Service Commission categories. All years now use the supplied final canvass CSVs; the archived workbook import was superseded.

Year changes preserve the camera and selected **county**. A selected precinct falls back to its county because redistricting, numbering and boundaries changed; the app never claims precinct IDs are longitudinal matches. Compare county totals for consistent geography. Historical full-district outlines are omitted rather than applying today's commission boundaries to old elections. Rural Valier's congressional portions use the verified 2022–2030 congressional boundaries for both published years. Counts and candidate labels come from the final canvass files. No separate write-in category is present; all supplied candidate/choice rows are included. See [final-canvass audit](docs/final-canvass-audit.md).

Only 2026 data loads initially. Historical geometry/index/provenance and the selected result file load when requested, then cache for the session. Year switching retains one Mapbox instance. To remove this optional comparison from the final UI, set **`enableYearComparison: false`** in `src/config.js`, then rebuild. The default stays 2026 and no historical data is requested.

Routine `npm run data:build` rebuilds both published years offline from the final CSVs and publishes local output only after every year validates. Earlier workbook snapshots remain under `sources/history/` for reference and the migration comparison; they are never read by the production result builder. The application and ordinary data builds require no Python.

The 2024 and 2026 precinct geometry is meaningfully different and is never interchanged. 2024 uses the audited original notebook-era MSL compilation (727 polygons); 2026 uses the audited May 2026 MSL compilation (728 polygons). See [year-specific geography](docs/year-specific-geography.md) for a reproducible comparison and its limits.

Historical boundaries are local copies of the original notebooks' MSL attachments. To reproduce their preparation/audit (only when reviewing geometry), use the GIS environment described below:

```sh
/tmp/mtfp-geometry-tools/bin/python scripts/prepare-history-geometry.py
/tmp/mtfp-geometry-tools/bin/python scripts/audit-history-geometry.py
npm run data:build
```

The historic preparation preserves every source feature and its polygonal footprint, repairs invalid rings with GEOS, and drops only degenerate zero-area linework. It performs no simplification, gap filling or boundary reassignment. Original attachments, source references, overrides and independent audit receipts are in `sources/history/<year>/`.

## Geometry updates

Do not substitute the 2024 notebook geometry for the **2026** map. Original May 2026 MSL service responses and metadata are in `sources/geometry`. Retrieve a new official dataset only when needed and retain its exact response, query, vintage, retrieval date and terms. The geographic audit uses Python 3.11+ with GEOS/PROJ packages; Python is not needed by the app, Vite builds or ordinary result updates.

```sh
python3 -m venv /tmp/mtfp-geometry-tools
/tmp/mtfp-geometry-tools/bin/python -m pip install -r requirements-geometry.txt
npm run geometry:build
/tmp/mtfp-geometry-tools/bin/python scripts/audit-geometry.py
npm run data:build
npm run data:validate
```

The preparation preserves original county FIPS/precinct strings, shared boundaries and multipart shapes; the independent spatial audit verifies validity, distortion and geographic coverage. Keep the original geometry whenever simplification changes parts/holes or fails validity. Explicit preservation exceptions are documented in `sources/geometry/preserve-originals.json`. Do not repair a shape by drawing or inventing boundaries. The data build checks the audit against prepared-geometry hashes.

## Congressional split precincts

Rural Valier reports separate House 1 and House 2 results. The map draws only the precinct's intersection with the selected district; its other portion is shown as no reported contest. Hover, selection outlines and result cards follow the clipped portion. Statewide races use the original complete precinct. Votes are never allocated by polygon area or repeated in totals.

The two clipped features per year are loaded only on first use of a House race, cached and drawn in a small separate Mapbox source. Routine data builds need no GIS dependency. Their audit pins both source geometries, clipping script and output hashes. To regenerate after an approved geometry update:

```sh
/tmp/mtfp-geometry-tools/bin/python scripts/prepare-congressional-parts.py
npm run data:build
npm run data:validate
npm run test:unit
npm test
```

This optional GIS step uses the pinned environment described above. It verifies valid nonempty polygons, no area outside either input, no overlap between the two portions and complete original precinct coverage. See [congressional clipping](docs/congressional-clipping.md) for boundary provenance, areas and interaction details. Unverified/new split precincts retain the explicit gray fallback until clipping is prepared and validated.

## Editorial configuration

| Edit | Location |
| --- | --- |
| Document title, optional year-comparison toggle, map instructions, extent, basemap | `src/config.js` |
| Published 2026 contest IDs/order | `sources/election/editorial.json` (`publishedRaceIds`), then data:build |
| Year inventories/default contests, source labels and explicit candidate/choice palettes | `scripts/build-final-data.mjs` and `scripts/final-results-lib.mjs`, then data:build |
| Source race names and candidate labels | Authoritative final CSVs; review corrections, then rebuild |
| Contest grouping/order and boundary eligibility validation | `scripts/build-final-data.mjs` / `scripts/final-results-lib.mjs` |
| Exact notebook palettes, thresholds, missing/zero/tie colors | `src/election/colors.js` |
| Legend labels and overall share explanation | `src/ui/legend.js` |
| Display rounding and textual result messages | `src/ui/results.js` |
| Breakpoints, map/panel sizing and typography | `src/style.css` |
| Final status, received date and source declaration | `sources/final-results/metadata.json`, then data:build |
| Join exceptions | `sources/geometry/crosswalk-overrides.json`; require evidence |
| Destination and approval state | `deployment/target.json` |

Source metadata is canonical in races.json, not repeated in every precinct result. Additional contest files load on demand and cache in memory. Feature state changes colors without resending geometry. Precinct selection and race switching preserve the camera. Keyboard readers can pan/zoom the map and use Enter or Space to select the area at its center crosshair. The fitted opening zoom is the minimum; maximum pan bounds match that opening viewport, keeping exploration inside its extent. Both constraints are recalculated when the frame changes size. Text is inserted with textContent, not interpreted as source HTML.

## Local handoff build and plan

```sh
npm run build:plan
npm run deploy:plan -- --invalidate
```

This prepares `dist/` and a read-only plan without production credentials. Its receipt explicitly forbids applying the build. Configure the production token and use the release workflow below before any authorized publication. The handoff plan is saved in `docs/deployment-plan.txt`.

## Release

```sh
npm run build:production
BUILD_ROOT=dist node tests/serve-build.js
# Review http://127.0.0.1:4176/elections/2026/precincts/index.html
npm run deploy:plan -- --invalidate
```

`build:production` requires an explicit real production public token in the environment or `.env.production.local`; it refuses development-token fallback. The deployment target is proposed, unapproved and separate from the inherited pipeline path. Plan-only is the default; actual apply requires explicit authorization and approved configuration. **No deployment was performed.** Full release, caching, iframe, CSP checks and rollback instructions: [docs/deployment.md](docs/deployment.md). Example iframe: [deployment/newspack-embed.html](deployment/newspack-embed.html).
