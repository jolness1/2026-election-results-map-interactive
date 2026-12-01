# Local implementation handoff

**Current publication scope:** 2026 (default) and 2024 only. 2022 is archived outside the public build. Each published year retains its own precinct geometry and congressional portions; see [year-specific-geography.md](year-specific-geography.md). Earlier three-year counts below are historical audit evidence.

**Current source update — December 1, 2026:** All three years now use `sources/final-results/{year}-general.csv` as the authoritative final canvass. Earlier unofficial/workbook findings below describe the superseded inputs. See [final-canvass-audit.md](final-canvass-audit.md) for current schemas, status, counts, source checks and limits.

Latest scope: optional 2026/2024/2022 comparison with year-specific geometry (see [historical-data-audit.md](historical-data-audit.md)); nine published 2026 contests; no masthead, search, or county/precinct dropdowns; keyboard center selection and a fitted minimum zoom. See [interface-updates.md](interface-updates.md). Historical inventory/counts below describe the initial migration unless marked current.

Subsequent requested changes: see [interface-updates.md](interface-updates.md) for performance improvements, county/statewide sidebar behavior and purple/gold/teal color updates, and [boundary-review.md](boundary-review.md) for the evidence needed to resolve disabled races.

The fork is a working static 2026 Montana election-results application. No deployment has occurred. Production publication remains pending an approved Mapbox browser token, destination approval, editorial resolution/acceptance of the documented geography limits and real-host framing/CSP checks.

## Application and architecture

Vite, native JavaScript and the inherited Mapbox dependency remain. One Mapbox instance renders local precinct fills/outlines, hover/selected outlines, counties, state, reservations and selected congressional/PSC district borders. Stable county-qualified precinct IDs are promoted into Mapbox feature IDs. Color updates use feature state; geometry stays loaded. Contest results load on demand, cache in memory and use a revision guard against stale responses. Native HTML presents all candidate counts, shares and margins independently of the canvas. A single native selector offers nine published contests. Map-based county/precinct selection, keyboard center selection, focus restoration, live announcements, reduced-motion navigation and touch selection are implemented. The opening fitted extent is the minimum zoom.

The interface works at 320, 375, 390, 600, 760, 800 and 1200px widths, including short viewports and an article-width iframe. No photo gallery, profile controls, pipeline route or photos ship in the app.

## Differences from Observable

- Preserves precinct choropleth at every zoom; county hover at overview and precinct hover at close zoom; exact red/blue/green/purple/orange palettes, 60% opacity, thresholds and all-candidate denominator.
- Uses verified 2026 input instead of hardcoded 2024 candidates. Senate remains the default. Publishes the requested federal, Supreme Court, ballot-measure and Public Service Commission contests; legislative and district-court contests remain in the source audit but are excluded from the public menu and result files.
- Maintains one map and camera during contest switching instead of Observable recreating reactive map instances.
- Adds persistent tap details, dismiss, text alternative, keyboard selection, explicit missing/zero/tie/split states and race-aware result cards.
- Uses current MSL geometry and explicit county-FIPS crosswalks, rather than 2024 shapes and broad text substitutions. Ambiguities remain visible.
- Uses Light v11 instead of Light v10, suppresses transport/POI clutter, and fits the full state on phones. Local QA screenshots use a quiet **fixture background**, so they verify polygons, colors and controls but do not show live Mapbox geographic labels.
- Retains full calculation precision instead of the attachment's five-decimal margin storage. All 9,845 tested 2024 attachment records confirm the formula; no actual 2026 color bins change under either convention.

## Provenance and reconciliation

Source repository: https://github.com/mtfreepress/sos-election-data-interface at `f265c997357082f30e3ca7dd680376c8bb19517d`. Snapshot `sos-data/2026/general/2026-11-20-live`; processing timestamp `2026-11-20T21:02:37.420031+00:00`. Requested outputs/ CSVs are aggregates; mapped records come from accompanying cleaned/ precinct results and reconcile to cleaned/ county totals. Offline snapshots and SHA-256 provenance are committed.

Geometry: Montana State Library MSDI layers 10/8/69/34/40/7; precinct metadata publication May 6, 2026, retrieved November 22. ArcGIS transformed EPSG:6514 to EPSG:4326. Original responses are retained losslessly gzipped. Same ID_UK lineage as all 727 original notebook features, plus Rexford. Shared-topology 10-meter simplification preserves original geometry where necessary; all polygon layers pass independent GEOS validity, with max measured displacement about 10.013 meters. See [geometry spatial audit](geometry-spatial-audit.json).

- 146 recognized contests; 142 enabled; 281 canonical candidate/choice entries.
- 727 / 728 source precincts matched, using 83 explicit alias overrides; no duplicate or ambiguous matches.
- All **14,933 recognized raw candidate records** match normalized counts.
- All **1,385 candidate/county comparisons** reconcile exactly; no unexplained numerical discrepancies.
- Carbon precinct 8 remains unmatched (ward 1 versus ward 2). Senate source/county total 489,269 = 488,799 matched + 470 unmatched; CI-132 481,028 = 480,566 + 462. County legend/hover totals retain these votes.
- Five district conflicts disable HD-27, HD-30, HD-32 and SD-14. Their normalized records remain inspectable.
- Pondera `35_VALIER RURAL` reports 181 west / 34 east House candidate votes. The undivided polygon stays gray for those contests; details preserve each portion's counts.
- Nine all-zero records are identified in Flathead PCT 56, distinctly from missing data.
- Official source geometry leaves about 356.878 km² of the county union without precinct polygons, chiefly Lake County. It is not filled by invented geometry. Small additional simplification edge slivers are quantified in the report.
- Unofficial; write-ins excluded; one partly reported precinct in the source header. No turnout or registration calculation is claimed.

Machine-readable reports: `public/data/validation.json`, `crosswalk.json`, `provenance.json`. Reproducible editorial examples: [editorial-spot-checks.md](editorial-spot-checks.md), with exact values and display rounding in the adjacent JSON.

## Verification and screenshots

Final results: **25 unit/deployment tests and 30 Playwright tests passed**. Data validation, independent spatial audit, raw-record spot checks and the static local build/plan also passed.

The unit suite covers identifiers/leading zeros, CSV/schema/count errors, duplicates, multi-candidate/independent/ballot/nonpartisan palettes, margins, ties, zero/missing states, county reconciliation, real source records, deterministic bytes, original notebook rounding, deployment allowlists, immutable/short caches, prefix protection and non-publishable receipts. Browser tests use actual WebGL rendering and real precinct/results files with remote Mapbox style fixtures. They cover one map instance, real rendered feature IDs/state, selection/hover/touch/keyboard, stale requests, errors, missing/invalid tokens, nested production rendering, article iframe and responsive sizes.

Screenshots inspected and retained:

- [Desktop](screenshots/election-1200.png)
- [390px phone](screenshots/election-390.png)
- [320px phone](screenshots/election-320.png)
- [760px article](screenshots/election-760.png)
- [Nested production bundle](screenshots/nested-production.png)
- [Observable desktop](observable-map-1200.png) and [Observable phone](observable-map-390.png)

The original rendering clips its wide fixed container at narrow widths; the replacement stays within its frame. Visual comparison concerns the same scale/palette/outline semantics, not different election outcomes. Production-token and real-host CSP/framing validation cannot be completed without the approved credential and host configuration.

The feature-state versus setData benchmark is in [rendering-benchmark.json](rendering-benchmark.json). Local three-run measurements support retaining geometry in the renderer; they are not a performance promise on readers' devices.

## Exact local commands

```sh
npm install
cp .env.example .env.local
# Set VITE_MAPBOX_TOKEN to your public browser token.
npm run dev
```

```sh
npm run data:build
npm run data:validate
npm run data:spot-check
npm run test:unit
npm test
npm run build:plan
npm run deploy:plan -- --invalidate
BUILD_ROOT=dist node tests/serve-build.js
```

The final preview URL is `http://127.0.0.1:4176/elections/2026/precincts/index.html`. `dist/` is the generated static local build. Its plan-only receipt has `publishable: false`: no production token was supplied. Enter an approved token and run `npm run build:production` to create a release receipt. No AWS operation is needed for any command above.

## Release safety and remaining editorial decisions

Proposed destination `/elections/2026/precincts/` is still unapproved. `/pipeline/` fails validation. Deploy defaults to planning, requires explicit apply, verifies hashes/allowlisted paths/types, uploads HTML last, uses the configured prefix for invalidation and never deletes the previous graphic. See [deployment.md](deployment.md) for exact publication and rollback procedures and [deployment-plan.txt](deployment-plan.txt) for the concrete non-destructive plan. No cloud resources or account settings were changed.

Before publication: approve the destination/token, review the unresolved Carbon and district issues, approve the explicit new nonpartisan candidate color assignments, and verify the actual Newspack/CloudFront framing and CSP behavior. Preserve unofficial/write-in/partial-reporting caveats unless a new verified source warrants changing them. GIS source informational-use terms and per-county vintage limitations are documented; there is no blanket assertion that every county's legal November geometry has been certified.

The full changed/added/removed file inventory is [changed-files.txt](changed-files.txt). Major additions are the data/GIS pipeline, election calculation/color modules, runtime loader/UI, source snapshots, normalized outputs and audit/release documentation. Main/map/data/style/index modules and Playwright/build/deploy infrastructure were adapted. Gallery, map photo buttons, people/profile/caption/photo modules, importers, photo fixtures and all public photos/route/profile geometry were removed. Historical raw pipeline source and release archives remain outside the application/public build.

Vite reports a large Mapbox vendor chunk in token-enabled builds; this is the retained mapping dependency, loaded through a dynamic map-module import. No additional frontend framework was introduced. Local `npm audit` after the compatible Vite update reported zero vulnerabilities. Final source changes are committed at milestone boundaries; see git log for audit, data-pipeline and final implementation commits.
