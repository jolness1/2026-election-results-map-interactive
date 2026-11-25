// Local QA profiler: real Mapbox geometry, fixture basemap, no live token requests.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const baseline = process.argv.includes("--baseline");
const reference = (path) =>
  execFileSync("git", ["show", `3c8be3d:${path}`], { encoding: "utf8" });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
if (baseline)
  await page.route("http://127.0.0.1:4175/", (route) =>
    route.fulfill({ contentType: "text/html", body: reference("index.html") }),
  );
if (baseline)
  await page.route("**/src/main.js*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: reference("src/main.js")
        .replace(
          "mapbox-gl/dist/mapbox-gl.css",
          "/node_modules/mapbox-gl/dist/mapbox-gl.css",
        )
        .replace(
          "import.meta.env.VITE_MAPBOX_TOKEN",
          '"pk.local-test-placeholder"',
        ),
    });
  });
await page.route("**/src/map.js*", async (route) => {
  const response = await route.fetch();
  await route.fulfill({
    response,
    body: (baseline
      ? reference("src/map.js").replace(
          /import mapboxgl from "mapbox-gl";/,
          'import mapboxgl from "/node_modules/.vite/deps/mapbox-gl.js";',
        )
      : await response.text()
    ).replace(
      "map.touchZoomRotate.disableRotation();",
      "window.__profileMap=map;map.touchZoomRotate.disableRotation();",
    ),
  });
});
await page.route("**/src/ui/results.js*", async (route) => {
  const response = await route.fetch();
  await route.fulfill({
    response,
    body: (baseline
      ? reference("src/ui/results.js")
      : await response.text()
    ).replace(
      "container.replaceChildren();",
      'if(container.id === "tooltip") window.__tooltipRenders = (window.__tooltipRenders || 0) + 1; container.replaceChildren();',
    ),
  });
});
await page.route(/https:\/\/[^/]*mapbox\.com\//, (route) =>
  route.fulfill({
    json: route.request().url().includes("/styles/v1/")
      ? {
          version: 8,
          sources: {},
          layers: [
            {
              id: "background",
              type: "background",
              paint: { "background-color": "#eef0ef" },
            },
          ],
        }
      : {},
  }),
);
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
const start = Date.now();
await page.goto("http://127.0.0.1:4175");
await page.locator('#legend[aria-busy="false"]').waitFor();
await page
  .waitForFunction(() => window.__profileMap?.isSourceLoaded("precincts"))
  .catch(async (e) => {
    console.log(await page.locator("#map-status").textContent());
    throw e;
  });
await page.waitForFunction(
  () => window.__profileMap.loaded() && !window.__profileMap.isMoving(),
);
await page.evaluate(
  () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    ),
);
const loadedMilliseconds = Date.now() - start;
const stats = await page.evaluate(async () => {
  const map = window.__profileMap;
  let queries = 0,
    filters = 0;
  const query = map.queryRenderedFeatures.bind(map),
    filter = map.setFilter.bind(map);
  map.queryRenderedFeatures = (...args) => {
    queries++;
    return query(...args);
  };
  map.setFilter = (...args) => {
    filters++;
    return filter(...args);
  };
  window.__tooltipRenders = 0;
  const point = map.project([-109.3, 47.2]);
  const start = performance.now();
  for (let i = 0; i < 60; i++)
    map.fire("mousemove", {
      point: map.project([-109.3 + i / 100000, 47.2]),
      lngLat: map.unproject(point),
    });
  const dispatchMilliseconds = performance.now() - start;
  await new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(r)),
  );
  return {
    pointerEvents: 60,
    dispatchMilliseconds,
    featureQueries: queries,
    filterUpdates: filters,
    tooltipContentRenders: window.__tooltipRenders,
    elapsedMilliseconds: performance.now() - start,
  };
});
writeFileSync(
  process.argv[2] || "docs/performance-after.json",
  JSON.stringify(
    {
      environment:
        "Local Chromium, 1200×900, real polygons and fixture basemap; 60 same-feature mousemove events in a burst",
      version: baseline ? "3c8be3d" : "working tree",
      loadedMilliseconds,
      ...stats,
    },
    null,
    2,
  ) + "\n",
);
console.log(stats);
await browser.close();
