# Montana 2026 precinct election map

A standalone static newsroom graphic using Vite, Mapbox GL JS and native JavaScript modules. Actual 2026 general-election counts, geography and per-contest results ship locally. There is one map instance, no Observable runtime, backend, geocoder or live election-data dependency.

The source capture is **unofficial**, processed November 20, 2026, with write-ins excluded. Of 728 source precincts, 727 match geometry. Carbon precinct 8 remains unmatched. Nine requested federal, ballot-measure, Supreme Court and Public Service Commission contests are published; legislative and district-court races are excluded. The full source audit retains five legislative boundary conflicts for future reference. Pondera's split congressional precinct has textual counts but no lead fill. See [methodology](docs/methodology.md), [source audit](docs/source-audit.md), [data audit](docs/data-audit.md) and [editorial checks](docs/editorial-spot-checks.md).

The app starts with a single nine-contest selector and no masthead, search or geographic dropdowns. The sidebar shows Montana totals until a county or precinct is chosen. Overview hover previews county totals; close zoom enables precinct selection. Independent/Libertarian ramps use the newsroom's purple/gold bases, with dashed teal reservation outlines. See [interface/performance changes](docs/interface-updates.md) and [how to resolve boundary review](docs/boundary-review.md).

## Local setup

Node.js 22.12+ is required. Browser testing needs Chromium; install it if not already available.

```sh
npm install
cp .env.example .env.local
# Add your public Mapbox token to .env.local as VITE_MAPBOX_TOKEN=pk.…
npm run dev
```

Open the URL printed by Vite. Restart Vite after changing the token. Public browser tokens are exposed in the built client by design; restrict the production token to approved URLs. Never commit a real token. Without a token the app shows a clear configuration message and retains text results through the county/precinct controls.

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

To use a new source capture:

```sh
git clone https://github.com/mtfreepress/sos-election-data-interface.git ../sos-election-data-interface
git -C ../sos-election-data-interface rev-parse HEAD
npm run data:build -- \
  --input ../sos-election-data-interface/outputs/2026/general \
  --geometry sources/geometry/prepared/precincts.geojson
```

The outputs directory has aggregate CSVs; the command locates its repository-relative `cleaned/2026/general` sibling containing precinct votes, county totals and source validation. You can supply that cleaned directory directly. It rejects aggregate-only input. Pin/review the desired source commit before building; the command records the actual SHA and file checksums. Do not edit normalized votes to resolve discrepancies.

Review `public/data/validation.json` for all unmatched records, explicit overrides, zeros, split precincts, district conflicts, county coverage and per-contest county reconciliation. A successful count reconciliation does not authorize a geographic override. Obtain county/editorial verification before changing crosswalks or district metadata. Commit the new raw snapshots/source manifest under `sources/election` together with processed outputs; regenerate the editorial checks against that snapshot. Never retain stale raw snapshots while claiming a new source capture. The upstream README documents fetching/parsing corrected or certified workbooks; this app does not assert certification automatically.

```sh
npm run data:validate
npm run data:spot-check
npm run test:unit
npm test
npm run build
```

Build to an alternate local directory with `npm run data:build -- --out /tmp/election-data-review` for comparison. Normal data builds validate completely before replacing the prior local output directory. Identical inputs yield byte-identical outputs, including source timestamps.

## Geometry updates

Do not substitute the 2024 notebook geometry. Original May 2026 MSL service responses and metadata are in `sources/geometry`. Retrieve a new official dataset only when needed and retain its exact response, query, vintage, retrieval date and terms. The geographic audit uses Python 3.11+ with GEOS/PROJ packages; Python is not needed by the app, Vite builds or ordinary result updates.

```sh
python3 -m venv /tmp/mtfp-geometry-tools
/tmp/mtfp-geometry-tools/bin/python -m pip install -r requirements-geometry.txt
npm run geometry:build
/tmp/mtfp-geometry-tools/bin/python scripts/audit-geometry.py
npm run data:build
npm run data:validate
```

The preparation preserves original county FIPS/precinct strings, shared boundaries and multipart shapes; the independent spatial audit verifies validity, distortion and geographic coverage. Keep the original geometry whenever simplification changes parts/holes or fails validity. Explicit preservation exceptions are documented in `sources/geometry/preserve-originals.json`. Do not repair a shape by drawing or inventing boundaries. The data build checks the audit against prepared-geometry hashes.

## Editorial configuration

| Edit | Location |
| --- | --- |
| Document title, map instructions, extent, basemap | `src/config.js` |
| Published contest IDs/order, label overrides, default contest, candidate/choice palette assignment, caveats | `sources/election/editorial.json`, then data:build |
| Source race names and candidate labels | Actual county/precinct input records; correct upstream, then rebuild |
| Contest grouping/order and boundary eligibility validation | `scripts/build-election-data.mjs` |
| Exact notebook palettes, thresholds, missing/zero/tie colors | `src/election/colors.js` |
| Legend labels and overall share explanation | `src/ui/legend.js` |
| Display rounding and textual result messages | `src/ui/results.js` |
| Breakpoints, map/panel sizing and typography | `src/style.css` |
| Source status/date/reporting header | Generated `public/data/provenance.json`, from source validation |
| Join exceptions | `sources/geometry/crosswalk-overrides.json`; require evidence |
| Destination and approval state | `deployment/target.json` |

Source metadata is canonical in races.json, not repeated in every precinct result. Additional contest files load on demand and cache in memory. Feature state changes colors without resending geometry. Precinct selection and race switching preserve the camera. Keyboard readers can pan/zoom the map and use Enter or Space to select the area at its center crosshair. The fitted opening zoom is the minimum and is recalculated when the frame changes size. Text is inserted with textContent, not interpreted as source HTML.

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
