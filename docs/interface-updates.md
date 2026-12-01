# Interface and performance revision

## Sidebar behavior

The initial card shows **Montana totals** for the selected contest, calculated from independent county totals, including unmapped precinct votes. For district contests it is labeled contest-wide instead of implying every Montana voter was eligible.

At overview scale, clicking/tapping a county pins its totals. At close zoom, clicking/tapping a precinct pins its record. Hovering either scope shows only a tooltip and never replaces the pinned sidebar. Without a selection, the sidebar retains Montana totals. Keyboard users can pan with arrows and select the center area with Enter. Zooming back out changes a pinned precinct's card to its county totals. Clearing selection returns to Montana totals. Every scope updates on contest changes without moving the camera.

The county/precinct cutoff remains zoom 6 for map viewports wider than 600px, otherwise 4.5. Higher map zoom numbers mean a closer precinct view; “overview” here means the view of the whole state. County summaries never replace the precinct choropleth.

## Less work during interaction

The earlier implementation queried geographic features, reset outline filters and rebuilt the entire tooltip table on every mousemove. The revised map coalesces moves into one callback per animation frame, changes outline filters only when the geographic target changes and reuses tooltip content for the same target/contest. County hit-testing at overview uses the county layer directly. The sidebar changes only on selection, scope or contest changes. County/statewide calculations and number formatting are cached.

Precinct highlights now filter to the relevant feature instead of running an opacity-zero outline over every precinct. Worker GeoJSON contains only the properties required for rendering; full source identifiers/audit fields remain in the published files. Sources use a smaller tile buffer (16 pixels) and stop generating new source tiles above zoom 12, overscaling to the existing maximum zoom 14. No source votes or published geographic coordinates were changed.

The default contest starts downloading as soon as its index arrives, alongside geometry. Congressional and PSC polygons load only when a relevant contest is first selected, then remain cached. A late outline request cannot overwrite the current race filter or results. Approximately 1.8 MB of uncompressed district geometry is deferred from the initial request set (exact sizes are determined by current artifacts).

Before/after local profiles are in `performance-before.json` and `performance-after.json`. With 60 same-feature mousemove events in a burst, the repeated geographic queries and table rebuilds fall from 60 each to 1 each. These are local Chromium fixture measurements, not a guarantee for all devices or networks. The profile waits for the initial map to finish drawing; first-load timings remain sensitive to caches and browser startup.

Reproduce using the local dev server with a fixture token, and a separate terminal:

```sh
VITE_MAPBOX_TOKEN=pk.local-test-placeholder npm run dev -- --port 4175 --strictPort
node scripts/profile-interaction.mjs docs/performance-before.json --baseline
node scripts/profile-interaction.mjs docs/performance-after.json
```

Baseline mode reads commit `3c8be3d` through Git without changing the checkout. The profiler substitutes a local style and never sends the placeholder token to Mapbox. Dev serves large JSON without the production CDN's compression/cache behavior, so publication may improve loading; the interaction fixes apply in both development and production.

## Editorial color changes

Margin thresholds and 60% fill opacity are unchanged. Independent candidates now use a purple ramp anchored at **#6e5cb6**, and Libertarians a gold ramp anchored at **#d8a627**. The requested base is the 20–<30-point margin bin; lighter bins tint toward white, stronger bins darken. All legend, map and result-table colors share the same configuration in `src/election/colors.js`.

Reservation boundaries use **#075b60** deep teal, a dashed stroke and a white casing. The line pattern and casing distinguish reservations from candidate fills and the county/state/contest outlines. The legend reproduces the treatment. These are deliberate editorial changes from the original notebook palette.

## Boundary review

See [boundary-review.md](boundary-review.md) for each affected county, precinct, source district, conflicting MSL field and the precise evidence needed to resolve it. No review flags were bypassed during this interface revision.

The local before/after burst profile recorded about 59.4 ms versus 35.9 ms through the next two animation frames. This is a narrow interaction check; the after profile's initial-load time was longer in that individual run, so no overall startup-speed claim is made. The deterministic loading improvement is deferring 1,765,021 bytes (about 14% of the initial uncompressed project-data request set). A token-enabled local render benchmark also showed a median feature-state color update of about 17 ms in the revised renderer, versus about 65.9 ms in the prior recorded run; results vary by device/load.

Verification: 25 unit/deployment tests and 30 Playwright tests passed after the revision. Updated desktop/mobile, statewide and county screenshots are in `docs/screenshots/`. The local static build and read-only deployment plan were regenerated; no deployment occurred.

Hover tooltips now use a compact summary (maximum width 250px): location, contest, leader/margin, leader votes/share and a click hint. The full candidate table stays in the result panel after selection. Missing/zero/unverified cases use short explicit tooltip messages; complete explanations remain in the panel. Long contest names are visually limited to two tooltip lines. Four targeted browser checks passed, including compact size, selection, data-error handling and reuse of tooltip content; the desktop render was visually inspected.

The tooltip was subsequently revised to follow the editor-supplied notebook example: county and precinct on separate lines, italic contest name, a colored leader, raw vote margin plus whole-number percentage-point margin, total candidate votes and one colored text row per candidate/choice. Counts/shares use the same unrounded results as the sidebar; tooltip percentages follow the example's whole-percent display. The 250px width and small section spacing remain. “Candidate votes” replaces “votes cast” because ballot totals/write-ins are not supplied. County capitalization comes from the existing MSL county labels; no source-processing change was necessary. The editor-provided Bob Marshall Wilderness note appears for Flathead precinct 56 when the selected contest reports zero votes. Four targeted browser checks passed and the updated render was inspected.

Tooltip placement now checks the projected bounds of the hovered feature and any pinned selection, testing positions beside the feature and around the map edges while avoiding map controls. A placement stays stable within the same feature and is recalculated when the target/view changes or the pointer reaches it. Geographic bounds are cached; only two corners are projected per positioning calculation. If the selected shape occupies most/all of the viewport and no clear space exists, placement minimizes overlap while staying inside the map instead of moving the camera. County/precinct hover and selection outlines are explicitly stacked above all static county, precinct, reservation, state and contest boundary strokes. Thirty unit/deployment checks and four targeted browser checks passed, including actual county/precinct non-overlap and layer ordering; screenshots were inspected.

## Simplified publication and zoom limits — November 25

The public app now publishes exactly nine contests, in this order: U.S. Senate; U.S. House 1; U.S. House 2; CI-132; CI-133; I-194; Supreme Court Justice #4; Public Service Commission 1; Public Service Commission 5. The canonical list and commission display-label overrides live in `sources/election/editorial.json`. The builder still audits all 146 recognized source contests and records the 137 excluded IDs, but only the requested nine result files/index entries ship. Source snapshots and historical boundary-review evidence remain intact.

The single native contest selector replaces the grouped/searchable selector. The entire masthead/header, search control and county/precinct dropdown section have been removed. Unofficial status, source date and write-in caveats remain in the footer. County/precinct selection still works through map clicks/taps. Keyboard users can focus the canvas, use arrows to pan and +/− to zoom, and press Enter or Space to select the area under the center crosshair. The crosshair is shown for keyboard exploration, and selections are announced in the live region. At overview this selects a county; at close zoom it selects a precinct. No new alternative dropdown/search was introduced.

Minimum zoom is derived from the fitted opening Montana extent and actual map dimensions/padding. Zoom-out buttons, wheel gestures and keyboard navigation cannot go below that floor. Reset returns to the same fitted view, and resizing an iframe recalculates the floor for the new dimensions. User zoom/pan is otherwise retained; contest selection does not alter the camera. This restriction does not introduce an artificial maximum-zoom or prevent normal precinct exploration.

The zoom floor uses the exact fitted camera value, so Mapbox's Zoom out button is disabled at the opening view rather than leaving a tiny floating-point zoom step available. The app's ResizeObserver owns map resizing; overview frames refit when their size changes, while an already zoomed/panned reader keeps the camera subject to the new minimum.

Verification for this revision: all 31 unit/deployment checks and all 35 Playwright checks passed, including 320–1200px layouts, nested production assets, keyboard/touch selection, nine-contest publication, exact minimum zoom at phone/desktop sizes and responsive refitting. Data validation passed for nine contest files and 728 polygons; all original source reconciliation/audit evidence remains. The local plan build and read-only deployment plan were regenerated. Desktop/mobile renders were inspected and saved as `docs/screenshots/simplified-desktop.png` and `simplified-mobile.png`. No deployment occurred.

## Optional election-year comparison — November 25

Added 2024 and 2022 archived general-election data, separate original precinct geometry, full source provenance/crosswalk/reconciliation artifacts, and a compact native election-year selector. The default remains 2026. A race and selected county/camera persist when possible; unavailable races use an explicit fallback and precinct selections become their county rather than implying unchanged boundaries. Historical data loads on demand and caches by year. The same map instance, calculation and current editorial palettes remain. Set `enableYearComparison: false` in `src/config.js` to remove the optional comparison from the final UI. Full evidence, imports, inventories, geometry handling and verification: [historical-data-audit.md](historical-data-audit.md). All 38 unit/deployment checks and 41 browser checks passed; static build and read-only plan passed. No deployment occurred.

The legend now orders candidates/choices by overall vote share, descending, for every race/year. Sorting uses unrounded total votes (a common denominator), with alphabetical tie-breaking, without mutating canonical metadata. Four targeted race/year/browser checks passed; desktop and mobile screenshots were inspected/updated.

## Final-canvass ground truth — December 1

All three years now build votes and candidate/choice metadata exclusively from `sources/final-results/{year}-general.csv`. The UI shows Final canvass, removes unsupported earlier write-in/exclusion statements, and retains every supplied row. Candidate/choice labels follow the final files, including the 2022 name differences and For/Against choices. Geometry, the year menu, source-safe totals, vote-share legend order and interactions are retained. All 32,768 supplied mapped-scope candidate records equal their published counts; migration comparison found zero vote changes. Carbon 8 remains geographically unresolved. The previous live/workbook result builders were removed. All 41 unit/deployment checks, 41 browser checks, the local static build and the read-only plan passed. No deployment occurred. Current source schema, provenance, non-independent aggregate limits and validation: [final-canvass-audit.md](final-canvass-audit.md).

## Congressional portions — December 1

Rural Valier now uses the intersection of each election-year precinct with the adopted 2022–2030 congressional polygons. House 1/2 colors, hover, hit testing, selection outlines and tooltip bounds apply only to the active district's portion; statewide races restore the original whole precinct. The other portion is no-contest white and cannot select the active race's voters. Each district's raw results determine its own color, including opposite-party winners. Counts are unchanged and never allocated by area. The extra two-feature source loads only with House contests and caches by year. GEOS checks show zero overlap, uncovered precinct area or leakage outside the assigned district for all three years. Provenance, regeneration and limitations: [congressional-clipping.md](congressional-clipping.md).

Verification for clipping: 46 unit/deployment and 46 browser checks passed, with two further focused interaction/phone checks after the compact scope note. House 1/2 desktop and phone renders were inspected. Local static build and read-only deployment plan passed; no deployment occurred.

## Panning limits — December 1

The map's maximum pan bounds now match the geographic viewport of its fitted opening camera, while retaining the existing exact minimum zoom. At the full-state opening scale, panning cannot shift the map away; after zooming, the viewport remains within that opening rectangle. Reset and iframe resizing recalculate both constraints for the actual map dimensions. This uses the opening **visible** rectangle, including the responsive fit padding, rather than the tight state box: tight max bounds alone would force a square phone to zoom in and crop Montana. The restriction is rectangular, not a collision boundary following the irregular state outline; geographic margins already visible at startup remain part of the allowed extent.

The initial desktop and phone framing is preserved, native zoom/pan still work within the permitted range, and the map instance, race/year camera preservation and clipped precinct geometry are retained. County browser helpers now click the actual rendered county instead of artificially panning it to the center at minimum zoom; the dedicated keyboard test verifies center selection and panning after zooming. New checks verify keyboard limits at the floor, attempted far-away moves, the exact initial pan extent, zooming/reset and responsive recomputation at 390px and 1200px.

Verification for pan limits: all 48 browser checks and 46 unit/deployment checks passed. Three focused checks additionally passed after preserving overview/refit state when a reader attempts to drag at the zoom floor. The static local build and read-only deployment plan passed. No upload or AWS account changes occurred. Production token, authorized AWS credentials and explicit destination/release approval remain required for an actual publish; the concrete steps are in [deployment.md](deployment.md).

## 2026 / 2024 publication only

The selector and static build now include only 2026 (default) and 2024. 2022 source/audit material remains archived, while its published index, result files and geometry are removed from the build and excluded by the upload allowlist. The 2024 precinct data was already held separately; a new reproducible geometric comparison confirms it must not be replaced by 2026 shapes. Each published polygon is tested against its own year's prepared geometry, and each year retains its own clipped Valier portions. See [year-specific-geography.md](year-specific-geography.md) and [the comparison report](precinct-2024-2026-comparison.json).

Verification for the two-year publication: 48 unit/deployment and 48 browser checks passed. Both year-specific geometry sets and congressional portions are preserved, the 2024 mobile render was inspected, and the local build/read-only 42-file plan passed. No deployment occurred.

## Reset control placement

The button is now labeled **Reset map** and sits in a compact toolbar above the geographic viewport, aligned to the right. It can no longer cover northwest Montana at the opening desktop view or overlap geography on phones. Configured instructions can share that toolbar; empty instructions stay hidden. The existing reset camera behavior, zoom/pan bounds, native keyboard focus and touch target size remain. Fifteen targeted browser checks passed across 320–1200px, including a geometric non-overlap assertion, keyboard access, reset/resize behavior and tooltip placement. The desktop render was inspected; the local build and read-only deployment plan passed. No deployment occurred.

## Wilderness panel and legend cleanup

Flathead precinct 56 now shares the exact Bob Marshall Wilderness note between the persistent results panel and hover tooltip, in both 2024 and 2026. It is identified by county FIPS 029 and original precinct number 000056, so historical feature-ID prefixes do not break the message. The note replaces the zero/missing-result table; any future positive or incomplete result would retain its actual data treatment. The legend no longer lists Missing / unverified or No reported contest; the underlying gray/white map states and explanatory messages remain. Tie, Zero votes and Reservation boundary keys are retained. Five targeted browser checks passed, including both-year notes, legend entries, hover and race switching; the repeated panel check produced `docs/screenshots/flathead-56-results.png`, which was visually inspected. The local build and read-only deployment plan passed. No deployment occurred.

## Conditional Reset map control

Reset map is back in its original upper-left position inside the geographic viewport. It stays hidden at the opening camera and appears after zooming or panning away; resetting hides it again. Visibility compares the actual center and zoom with the fitted opening camera and updates on movement and responsive resizing. Montana's framing is unchanged, and northwest Montana is unobstructed at load. Empty instructions remain hidden. Desktop and phone screenshots were inspected. Nine targeted browser scenarios passed, including camera limits, responsive fitting, keyboard navigation, year switching and tooltip placement; the pan-limit tests were updated because an extreme constrained move can already return to the opening view. The local build and read-only deployment plan passed. No deployment occurred.


## Pinned county sidebar and complete map reset

County hover now follows precinct behavior: it shows a tooltip while the sidebar retains the selected area or Montana totals. The county hover stroke is dark gray (#555555) and 2px wide; the selected county uses a thick 4px black (#111111) stroke above it, preserving the selection on shared edges. Thickness and tone distinguish hover from selection; precinct outlines retain their existing styling. Reset map clears county/precinct selections, hover highlights and tooltips and returns the opening camera, retaining the election year and contest. The reset button also appears for a selection at opening zoom, so selections can be cleared without zooming. Eleven focused browser scenarios passed for sidebar pinning, reset, hover styling/layer order, keyboard interaction, year switching and desktop/phone camera limits. The county and precinct screenshots were inspected. The local build and read-only deployment plan passed. No deployment occurred.
