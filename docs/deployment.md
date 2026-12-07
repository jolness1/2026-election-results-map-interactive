# Release and deployment

No deployment has been performed. The proposed destination is `https://projects.montanafreepress.org/elections/2026/precincts/index.html`. `deployment/target.json` retains the inherited bucket/CloudFront distribution, changes only the dedicated prefix, and records `prefixApproved: false`. The path requires editorial/hosting approval. The deployer refuses the old pipeline prefix even for plans. Neither preparation nor planning invokes AWS.

## Local release build

Use Node 22.12+ and the committed lockfile. Configure a real public browser token restricted to approved project URLs in `.env.production.local` or the build environment. The release script deliberately refuses `.env.local` fallback or placeholder tokens.

```sh
npm ci
npm run data:validate
npm run test:unit
npm test
npm run build:production
BUILD_ROOT=dist node tests/serve-build.js
```

Preview `http://127.0.0.1:4176/elections/2026/precincts/index.html` and `/elections/2026/precincts/embed.html`. Vite `base: './'` keeps application-owned asset/data URLs relative. No SPA rewrite is needed. A missing token still permits native text results, with an explicit map configuration message.

A normal `npm run build` produces a working static local build without requiring production credentials. It replaces `dist/` and removes any existing production receipt. If deployment reports a missing `dist/.production-build.json`, run `npm run build:production`, then rerun the deploy command. Browser tests replace only the Mapbox remote style with a local fixture and run the actual WebGL renderer against actual polygons/results; they do not validate a real production token or remote basemap availability. Live-token basemap QA remains a release check when an approved token is supplied.

## Concrete plan, approval, apply

`build:production` validates the published data and emits a SHA-256 inventory in `dist/.production-build.json`. That local receipt is never uploaded. The plan validates every file against its receipt, path and extension allowlists, rejects links and unexpected files, assigns MIME/cache metadata and prints the exact commands:

```sh
npm run deploy:plan -- --invalidate > /tmp/election-deployment-plan.txt
```

After explicit approval of both the destination and the reviewed release, set `prefixApproved` to true, rebuild if anything changed, rerun the plan and then:

```sh
npm run deploy:apply -- --invalidate
```

Do not run apply as part of local verification. `--apply` is required to execute uploads. No bucket creation, account setting change, deletion, `sync --delete`, or operation on `/pipeline/` is implemented. Every S3 object key is under the exact election prefix. Every CloudFront invalidation path is derived from that prefix. Upload assets/data before index.html; stop on the first AWS failure. Old hashed assets remain for earlier cached documents. The URL is derived from bucket+prefix in one place.

Mutable HTML/data use `public,max-age=300,must-revalidate`; hashed assets use one-year immutable caching. JSON and GeoJSON use `application/json` so existing CloudFront compression can apply. The script does not alter CloudFront settings. Static data updates are not atomic across multiple files: publish during a reviewed correction window, keep five-minute revalidation and invalidate mutable paths. A future requirement for zero mixed-version reads should use versioned data directories; do not assume per-object S3 uploads are a transaction.

## Rollback

Before a real apply, retain an authorized release archive containing the complete old `dist/` and its receipt, source commit, source-data commit and reviewed plan. For a rollback, restore that exact archived build to dist, run the same plan-only validation and inspect the election-only destination, then apply only with explicit rollback authorization. Invalidate mutable election paths. Do not delete old hashed assets or alter the pipeline prefix. Restoring only an old HTML file is insufficient because the mutable result files also need restoration.

## Newspack, framing and CSP

`deployment/newspack-embed.html` is the article snippet, including the CSS that breaks out of Newspack's centered article column and a script that sizes the iframe to its content. The graphic reports its height when content changes; the parent accepts messages only from that iframe and its configured origin. Keep the snippet's script, or install it through the site's custom JavaScript if the CMS strips script tags. Likewise, move the CSS into custom CSS if needed. Fixed heights are fallbacks until the resize message arrives; CSS alone cannot size a cross-origin iframe to its document. `public/embed.html` remains a fixed-height local demonstration. Avoid clipping with a restrictive scrolling=no attribute. Touch panning uses Mapbox cooperative gestures (two fingers to pan), reducing interference with article scrolling. Keyboard readers can use native selectors outside the canvas.

The app sets no X-Frame-Options or frame-ancestors restriction. Host policy cannot be verified without access to the proposed URL's response headers and the actual Newspack parent. Before publication, check the existing hosting policy permits framing from the publication domain and that the parent frame-src permits the projects domain. Do not weaken shared infrastructure headers globally. If a host CSP is applied, it must allow self-hosted scripts/styles/data, Mapbox HTTPS/tile/font endpoints, blob workers and image data/blob URLs required by Mapbox; scope frame-ancestors to the approved publication/preview origins. The local nested-server test does not assert an unknown production CSP. No extra iframe permissions are required. Outgoing height messages contain only the height and message type.

## Plan prepared without credentials

For a local handoff without a production token:

```sh
npm run build:plan
npm run deploy:plan -- --invalidate
```

This builds static files with no development-token fallback and emits a receipt marked `publishable: false`. The deployer accepts that receipt for a read-only plan and refuses it for apply, even if the destination is approved. The prepared handoff uses this mode; `docs/deployment-plan.txt` contains the reviewed commands. Rebuild with `build:production` and an approved public token before any authorized publication. Do not flip the receipt flag by hand.

Deployment unit tests execute apply branches only against a temporary fake `aws` executable. They perform no real AWS operations. Live upload/invalidation was not exercised.

### Optional historical comparison assets

The build now also includes `data/years.json` and the audited `data/history/2024/` static outputs. The upload allowlist admits only the published 2024 historical year, their known metadata/geometry files and normalized result files. All historical JSON/GeoJSON uses the same short cache policy and prefix-scoped `data/*` invalidation. No destination or approval status changed. Set `enableYearComparison: false` in `src/config.js` before rebuilding if the optional newsroom comparison should be absent from the final reader interface.

### Final-canvass update (December 1)

Production votes for all three years now build exclusively from `sources/final-results/{year}-general.csv` plus its source declaration. No upload layout, prefix, approval flag or cache policy changed. Rebuild and review `npm run data:build`, `data:validate`, `data:spot-check`, unit/browser checks and the plan before any authorized release. Do not use archived workbook/live-result scripts to update the final result files.

### Congressional clipping assets

Each year now includes the specifically allowlisted `congressional-parts.geojson`. House contests load that local file on demand. The prefix, approval flag, plan-only default, MIME policy and mutable-data caching/invalidation remain unchanged; no resources or existing pipeline files were altered.

## Current release preparation (December 1)

The configured destination remains `https://projects.montanafreepress.org/elections/2026/precincts/index.html`; `prefixApproved` is still false. The AWS CLI is installed locally, but no account/credential/permission check or AWS operation was performed. No `.env.production.local` file exists. A token may instead be supplied through the build environment; no secret values were inspected. The current local `build:plan` receipt is deliberately non-publishable.

To prepare an actual release:

1. Create/use a dedicated Mapbox **public** browser token with the required map-reading scopes and restrictions for the approved hosting/preview URLs. [Mapbox's URL restriction documentation](https://docs.mapbox.com/accounts/guides/tokens/) explains how these work. The default public token cannot receive URL restrictions; use a separately created public token. Put `VITE_MAPBOX_TOKEN=pk.…` in ignored `.env.production.local` or the build environment. Allow the chosen preview origin if testing the production token locally.
2. Use an authorized AWS profile/credentials with uploads limited to the existing election prefix in `projects.montanafreepress.org` and invalidation permission for distribution `E1G7ISX2SZFY34`. No infrastructure creation or shared policy change is required by this app. `AWS_PROFILE=your-profile` may be set in your terminal; authenticate using your organization's normal workflow. This has not been done automatically.
3. Run `npm run build:production`, preview the nested URL with `BUILD_ROOT=dist node tests/serve-build.js` in a separate terminal, and review the actual basemap plus the article iframe. Fixture-based browser checks cover the map/data/UI, but cannot validate the approved real token or the host's response headers. The iframe source and framing requirements are documented above and in `deployment/newspack-embed.html`.
4. Run `npm run deploy:plan -- --invalidate` and review the concrete release/destination. Publishing still requires explicit authorization. Only after that authorization, set `prefixApproved: true`, rerun the plan, retain the reviewed build/receipt for rollback, and run `npm run deploy:apply -- --invalidate`.

The production release uploads assets and data before HTML and invalidates only the election prefix's mutable paths. The original pipeline prefix is rejected by the deploy script. No upload has occurred.

### Two-year publication scope

The year index now exposes 2026 (default) and 2024 only. The local build omits all `data/history/2022/` assets, and the release allowlist rejects that retired prefix. Original 2022 inputs/audits remain outside public output. Existing remote objects are never deleted by the deployment script; no live deployment or deletion occurred during this change. Both published years retain their own geometry and congressional portions.
