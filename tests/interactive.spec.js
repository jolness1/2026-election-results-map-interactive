import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { calculate } from "../src/election/calculations.js";
import { colorFor } from "../src/election/colors.js";
const index = JSON.parse(readFileSync("public/data/races.json", "utf8"));
const precincts = JSON.parse(
  readFileSync("public/data/precincts.geojson", "utf8"),
);
const senate = JSON.parse(
  readFileSync("public/data/results/us-senate.json", "utf8"),
);
const race = (id) => index.races.find((r) => r.id === id);
const readResults = (id) =>
  JSON.parse(readFileSync(`public/data/results/${id}.json`, "utf8"));
async function fixture(page) {
  await page.route("**/src/map.js*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace(
        /container:\s*["']map["'],/,
        "container: 'map', localFontFamily: 'Arial',",
      )
      .replace(
        "map.touchZoomRotate.disableRotation();",
        "window.__testMap = map; window.__mapInstances = (window.__mapInstances || 0) + 1; map.touchZoomRotate.disableRotation();",
      );
    await route.fulfill({ response, body });
  });
  await page.route(/https:\/\/[^/]*mapbox\.com\//, (route) =>
    route.fulfill({
      json: route.request().url().includes("/styles/v1/")
        ? {
            version: 8,
            sources: {},
            layers: [
              {
                id: "fixture-background",
                type: "background",
                paint: { "background-color": "#eef0ef" },
              },
            ],
          }
        : {},
    }),
  );
}
// Most interaction cases use the statewide Senate fixture explicitly.
async function openMap(page, raceId = "us-senate") {
  await fixture(page);
  await page.goto("/");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(window.__testMap?.getLayer("precinct-fills")),
      ),
    )
    .toBe(true);
  await expect(page.locator("#legend")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("#status")).toBeHidden();
  await expect(page.locator(".mapboxgl-canvas")).toHaveCount(1);
  await expect
    .poll(() =>
      page.evaluate(() => window.__testMap.isSourceLoaded("precincts")),
    )
    .toBe(true);
  if (raceId) await change(page, raceId);
}
const counties = JSON.parse(
  readFileSync("public/data/counties.geojson", "utf8"),
);
async function selectMapFeature(page, kind, feature) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  const polygons =
    feature.geometry.type === "Polygon"
      ? [feature.geometry.coordinates]
      : feature.geometry.coordinates;
  for (const p of polygons)
    for (const ring of p)
      for (const [lon, lat] of ring) {
        bounds[0] = Math.min(bounds[0], lon);
        bounds[1] = Math.min(bounds[1], lat);
        bounds[2] = Math.max(bounds[2], lon);
        bounds[3] = Math.max(bounds[3], lat);
      }
  const id = kind === "county" ? feature.properties.FIPS : feature.id;
  await page.evaluate(
    ({ bounds, kind }) => {
      const map = window.__testMap;
      const camera = map.cameraForBounds(
        [
          [bounds[0], bounds[1]],
          [bounds[2], bounds[3]],
        ],
        { padding: 50, maxZoom: 10 },
      );
      map.jumpTo({
        center: camera.center,
        zoom: kind === "county" ? map.getMinZoom() : Math.max(7, camera.zoom),
      });
    },
    { bounds, kind },
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__testMap.loaded() &&
          window.__testMap.isSourceLoaded("precincts") &&
          window.__testMap.isSourceLoaded("counties"),
      ),
    )
    .toBe(true);
  const target = await page.evaluate(
    ({ bounds, id, kind }) => {
      const map = window.__testMap,
        layer = kind === "county" ? "county-hit-areas" : "precinct-fills";
      const a = map.project([bounds[0], bounds[1]]),
        b = map.project([bounds[2], bounds[3]]);
      const box = {
        left: Math.max(4, a.x),
        right: Math.min(map.getCanvas().clientWidth - 4, b.x),
        top: Math.max(4, b.y),
        bottom: Math.min(map.getCanvas().clientHeight - 4, a.y),
      };
      for (const fy of Array.from({ length: 20 }, (_, i) => (i + 0.5) / 20))
        for (const fx of Array.from({ length: 20 }, (_, i) => (i + 0.5) / 20)) {
          const point = [
            box.left + (box.right - box.left) * fx,
            box.top + (box.bottom - box.top) * fy,
          ];
          const f = map.queryRenderedFeatures(point, { layers: [layer] })[0];
          if (f && (kind === "county" ? f.properties.FIPS : f.id) === id)
            return map.unproject(point).toArray();
        }
      return null;
    },
    { bounds, id, kind },
  );
  expect(target).not.toBeNull();
  if (kind === "county") {
    const point = await page.evaluate((center) => {
      const p = window.__testMap.project(center);
      return { x: p.x, y: p.y };
    }, target);
    const box = await page.locator(".mapboxgl-canvas").boundingBox();
    await page.mouse.click(box.x + point.x, box.y + point.y);
    await expect(page.locator("#close-details")).toBeVisible();
    return;
  }
  await page.evaluate((center) => window.__testMap.jumpTo({ center }), target);
  await expect
    .poll(() =>
      page.evaluate(() => window.__testMap.isSourceLoaded("precincts")),
    )
    .toBe(true);
  await page.locator(".mapboxgl-canvas").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#close-details")).toBeVisible();
}
async function select(page, id) {
  await selectMapFeature(
    page,
    "precinct",
    precincts.features.find((f) => f.id === id),
  );
}
async function selectCounty(page, id) {
  await selectMapFeature(
    page,
    "county",
    counties.features.find((f) => f.properties.FIPS === id),
  );
}
async function change(page, id) {
  await page.locator("#race").selectOption(id);
  await expect(page.locator("#legend")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("#status")).toBeHidden();
}
async function visiblePoint(page) {
  return page.evaluate(() => {
    const m = window.__testMap;
    const c = m.getCanvas();
    for (let y = 100; y < c.clientHeight - 30; y += 25)
      for (let x = 90; x < c.clientWidth - 30; x += 25) {
        const f = m.queryRenderedFeatures([x, y], {
          layers: ["precinct-fills"],
        })[0];
        if (f) return { x, y, id: f.id };
      }
    return null;
  });
}

test("actual map, default results and explicit palette are correct; initializes once", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openMap(page, null);
  await expect(page.locator("#race")).toHaveValue("us-senate");
  await expect(page.locator("#legend")).toContainText("SETH BODNAR");
  await expect(page.locator("#legend")).toContainText("percentage points");
  const id = Object.keys(readResults("us-senate").records)[0];
  const expected = colorFor(
    calculate(readResults("us-senate").records[id].votes),
    race("us-senate"),
  );
  expect(
    await page.evaluate(
      (id) =>
        window.__testMap.getFeatureState({ source: "precincts", id }).color,
      id,
    ),
  ).toBe(expected);
  expect(await page.evaluate(() => window.__mapInstances)).toBe(1);
  expect(errors).toEqual([]);
  await expect(page.locator("body")).not.toContainText(
    /Bridger|Pipeline|photo profile/i,
  );
});
test("precinct selection presents every actual candidate count and display rounding", async ({
  page,
}) => {
  await openMap(page);
  const id = "30005-000001";
  await select(page, id);
  const f = precincts.features.find((f) => f.id === id);
  const record = senate.records[id];
  const result = calculate(record.votes);
  await expect(page.locator("#details h2")).toContainText(f.properties.county);
  await expect(page.locator("#details tbody tr")).toHaveCount(4);
  for (const c of result.candidates) {
    const meta = race("us-senate").candidates.find(
      (m) => m.id === c.candidateId,
    );
    const row = page
      .locator("#details tbody tr")
      .filter({ hasText: meta.label });
    await expect(row.locator("td").nth(0)).toHaveText(
      c.votes.toLocaleString("en-US"),
    );
    await expect(row.locator("td").nth(1)).toHaveText(
      `${(c.share * 100).toFixed(1)}%`,
    );
  }
  await expect(page.locator("#details")).toContainText(
    `${(result.margin * 100).toFixed(1)} percentage points`,
  );
});
test("race changes update selected precinct, legend, fill state and preserve camera", async ({
  page,
}) => {
  await openMap(page);
  await select(page, "30005-000001");
  const camera = await page.evaluate(() => [
    window.__testMap.getCenter().toArray(),
    window.__testMap.getZoom(),
  ]);
  await change(page, "ci-132");
  await expect(page.locator("#details")).toContainText("CI-132");
  await expect(page.locator("#details")).not.toContainText("KURT ALME");
  await expect(page.locator("#legend")).toContainText("Yes");
  const after = await page.evaluate(() => [
    window.__testMap.getCenter().toArray(),
    window.__testMap.getZoom(),
  ]);
  expect(after).toEqual(camera);
  expect(await page.evaluate(() => window.__mapInstances)).toBe(1);
  const result = calculate(readResults("ci-132").records["30005-000001"].votes);
  expect(
    await page.evaluate(
      () =>
        window.__testMap.getFeatureState({
          source: "precincts",
          id: "30005-000001",
        }).color,
    ),
  ).toBe(colorFor(result, race("ci-132")));
});
test("slower previous request cannot replace the current contest", async ({
  page,
}) => {
  await openMap(page);
  await page.route("**/data/results/us-house-west.json", async (route) => {
    await new Promise((r) => setTimeout(r, 650));
    await route.continue();
  });
  await page.locator("#race").selectOption("us-house-west");
  await page.locator("#race").selectOption("ci-133");
  await expect(page.locator("#legend")).toHaveAttribute("aria-busy", "false");
  await page.waitForTimeout(900);
  await expect(page.locator("#race")).toHaveValue("ci-133");
  await expect(page.locator("#legend")).toContainText("Yes");
  await expect(page.locator("#legend")).not.toContainText("AARON FLINT");
  expect(await page.evaluate(() => window.__mapInstances)).toBe(1);
});
test("map hover supports county summaries and precinct vote details; clicking selects", async ({
  page,
}) => {
  await openMap(page);
  let point = await visiblePoint(page);
  expect(point).not.toBeNull();
  const bounds = await page.locator("#map").boundingBox();
  await page.mouse.move(bounds.x + point.x, bounds.y + point.y);
  await expect(page.locator("#tooltip")).toBeVisible();
  await expect(page.locator("#tooltip")).toContainText("County");
  await page.evaluate(() =>
    window.__testMap.jumpTo({ center: [-109.3, 47.2], zoom: 7 }),
  );
  await expect
    .poll(() =>
      page.evaluate(() => window.__testMap.isSourceLoaded("precincts")),
    )
    .toBe(true);
  point = await visiblePoint(page);
  await page.mouse.move(bounds.x + point.x, bounds.y + point.y);
  await expect(page.locator("#tooltip")).toBeVisible();
  await expect(page.locator("#tooltip")).toContainText("candidate votes");
  await expect(page.locator("#tooltip .tooltip-candidate")).toHaveCount(4);
  const record = senate.records[point.id];
  for (const candidate of record.votes) {
    const meta = race("us-senate").candidates.find(
      (c) => c.id === candidate.candidateId,
    );
    const row = page
      .locator("#tooltip .tooltip-candidate")
      .filter({ hasText: meta.label });
    await expect(row).toContainText(
      `${candidate.votes.toLocaleString("en-US")} (${Math.round((candidate.votes / record.totalCandidateVotes) * 100)}%)`,
    );
  }
  await expect(page.locator("#tooltip h2 span")).toHaveCount(2);
  await expect(page.locator("#tooltip table")).toHaveCount(0);
  const tooltip = await page.locator("#tooltip").boundingBox();
  expect(tooltip.width).toBeLessThanOrEqual(250);
  expect(tooltip.height).toBeLessThan(300);
  await page.screenshot({
    path: "docs/screenshots/compact-tooltip.png",
    fullPage: true,
  });
  await page.mouse.click(bounds.x + point.x, bounds.y + point.y);
  await expect(page.locator("#close-details")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__testMap.getFilter("precinct-selected").at(-1),
      ),
    )
    .toBe(point.id);
});
test("unmatched and zero-vote precincts have explicit distinct states", async ({
  page,
}) => {
  await openMap(page);
  await select(page, "30009-000008");
  await expect(page.locator("#details")).toContainText(
    "labels in the results and boundary source conflict",
  );
  const v = JSON.parse(readFileSync("public/data/validation.json"));
  const zero = v.zeroVoteRecords.find((r) => r.raceId === "us-senate");
  await select(page, zero.precinctId);
  const wildernessNote =
    "This precinct contains the Bob Marshall Wilderness and doesn't conduct elections.";
  await expect(page.locator("#details")).toContainText(wildernessNote);
  await expect(page.locator("#details table")).toHaveCount(0);
  await page.screenshot({
    path: "docs/screenshots/flathead-56-results.png",
    fullPage: true,
  });
  await expect(page.locator("#details")).not.toContainText("NaN");
  await changeYear(page, 2024);
  const historical = JSON.parse(
    readFileSync("public/data/history/2024/precincts.geojson", "utf8"),
  );
  await selectMapFeature(
    page,
    "precinct",
    historical.features.find(
      (f) =>
        f.properties.countyFips === "029" && f.properties.NUMBER === "000056",
    ),
  );
  await expect(page.locator("#details")).toContainText(wildernessNote);
});
test("district eligibility clears old colors and displays no contest message", async ({
  page,
}) => {
  await openMap(page);
  const id = Object.keys(readResults("us-house-east").records).find(
    (id) => !readResults("us-house-west").records[id],
  );
  await select(page, id);
  await change(page, "us-house-west");
  await expect(page.locator("#details")).toContainText("No reported results");
  expect(
    await page.evaluate(
      (id) =>
        window.__testMap.getFeatureState({ source: "precincts", id }).color,
      id,
    ),
  ).toBe("#fafafa");
  await expect(page.locator('#race option[value="HD-30"]')).toHaveCount(0);
});
test("keyboard map selection, dismissal and navigation remain accessible without geographic dropdowns", async ({
  page,
}) => {
  await openMap(page);
  await expect(
    page.locator(".masthead, #race-search, #county, #precinct"),
  ).toHaveCount(0);
  const centerCounty = await page.evaluate(() => {
    const m = window.__testMap;
    return m.queryRenderedFeatures(
      [m.getCanvas().clientWidth / 2, m.getCanvas().clientHeight / 2],
      { layers: ["county-hit-areas"] },
    )[0].properties.FIPS;
  });
  await page.locator(".mapboxgl-canvas").focus();
  await page.keyboard.press("Enter");
  const county = counties.features.find(
    (f) => f.properties.FIPS === centerCounty,
  );
  await expect(page.locator("#details h2")).toHaveText(
    `${county.properties.NAMELABEL || county.properties.NAME} County`,
  );
  await expect(page.locator(".map-crosshair")).toBeVisible();
  await page.locator("#details").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("#close-details")).toBeHidden();
  await expect(page.locator(".mapboxgl-canvas")).toBeFocused();
  const floor = await page.evaluate(() => window.__testMap.getMinZoom());
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => window.__testMap.getZoom()))
    .toBeGreaterThan(floor);
  await page.locator(".mapboxgl-canvas").focus();
  const before = await page.evaluate(() => window.__testMap.getCenter().lng);
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => page.evaluate(() => window.__testMap.getCenter().lng))
    .not.toBe(before);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Reset map" }).click();
  await expect(page.locator(".mapboxgl-ctrl-attrib")).toBeVisible();
});
test("invalid and missing data produce useful errors without old result counts", async ({
  page,
}) => {
  await openMap(page);
  await select(page, "30005-000001");
  await page.route("**/data/results/ci-132.json", (route) =>
    route.fulfill({ json: { raceId: "wrong", records: {}, counties: {} } }),
  );
  await page.locator("#race").selectOption("ci-132");
  await expect(page.locator("#status")).toContainText("Invalid results");
  await expect(page.locator("#details")).toContainText(/results unavailable/i);
  await expect(page.locator("#details")).not.toContainText("KURT ALME");
  await page.route("**/data/results/ci-133.json", (route) =>
    route.fulfill({ status: 404, body: "missing" }),
  );
  await page.locator("#race").selectOption("ci-133");
  await expect(page.locator("#status")).toContainText("HTTP 404");
  await change(page, "us-senate");
});
test("startup rejects malformed geometry", async ({ page }) => {
  await fixture(page);
  await page.route("**/data/precincts.geojson", (route) =>
    route.fulfill({ json: { features: [] } }),
  );
  await page.goto("/");
  await expect(page.locator("#status")).toContainText(
    "Boundary data is empty or malformed",
  );
  await expect(page.locator(".mapboxgl-canvas")).toHaveCount(0);
});
test("nested static build without token retains accessible text results and relative assets", async ({
  page,
}) => {
  const failed = [];
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(r.url());
  });
  await page.goto("http://127.0.0.1:4176/elections/2026/precincts/index.html");
  await expect(page.locator("#map-status")).toContainText("VITE_MAPBOX_TOKEN");
  await expect(page.locator("#legend")).toContainText("SETH BODNAR");
  await expect(page.locator("#details")).toContainText(
    "489,269 candidate votes",
  );
  await expect(page.locator("#county, #precinct")).toHaveCount(0);
  expect(failed).toEqual([]);
  await expect(page.locator("body")).not.toContainText("Pipeline");
});
for (const [width, height] of [
  [320, 568],
  [375, 667],
  [390, 844],
  [600, 500],
  [760, 900],
  [800, 600],
  [1200, 500],
])
  test(`responsive ${width}×${height} with selected results`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page);
    await select(page, "30005-000001");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator("#details tbody tr")).toHaveCount(4);
    await expect(page.locator(".mapboxgl-ctrl-attrib")).toBeVisible();
    const box = await page.locator("#map").boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(340);
    if ([320, 390, 760, 1200].includes(width)) {
      mkdirSync("docs/screenshots", { recursive: true });
      await page.screenshot({
        path: `docs/screenshots/election-${width}.png`,
        fullPage: true,
      });
    }
  });
test("touch tap selects and dismisses a persistent card", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await openMap(page);
  const point = await visiblePoint(page);
  const bounds = await page.locator("#map").boundingBox();
  await page.touchscreen.tap(bounds.x + point.x, bounds.y + point.y);
  await expect(page.locator("#close-details")).toBeVisible();
  await page.locator("#close-details").tap();
  await expect(page.locator("#close-details")).toBeHidden();
  await context.close();
});

test("invalid Mapbox token shows a useful error while text results work", async ({
  page,
}) => {
  await page.route(/https:\/\/[^/]*mapbox\.com\//, (route) =>
    route.fulfill({ status: 401, json: { message: "Not Authorized" } }),
  );
  await page.goto("/");
  await expect(page.locator("#map-status")).toContainText("VITE_MAPBOX_TOKEN");
  await expect(page.locator("#legend")).toContainText("SETH BODNAR");
  await expect(page.locator("#details tbody tr")).toHaveCount(4);
});

test("split congressional precinct colors only its verified selected-district portion", async ({
  page,
}) => {
  await openMap(page);
  await select(page, "30073-000035");
  await change(page, "us-house-west");
  await expect(page.locator("#details")).toContainText(
    "Congressional District 1 portion only",
  );
  await expect(page.locator("#details")).toContainText("181 candidate votes");
  expect(
    await page.evaluate(
      () =>
        window.__testMap.getFeatureState({
          source: "precincts",
          id: "30073-000035",
        }).color,
    ),
  ).toBe("#fafafa");
  await change(page, "us-house-east");
  await expect(page.locator("#details")).toContainText("34 candidate votes");
});

test("rendered features retain stable string IDs and color state", async ({
  page,
}) => {
  await openMap(page);
  const point = await visiblePoint(page);
  expect(point.id).toMatch(/^30\d{3}-/);
  const state = await page.evaluate(
    (p) =>
      window.__testMap.queryRenderedFeatures([p.x, p.y], {
        layers: ["precinct-fills"],
      })[0].state,
    point,
  );
  const record = senate.records[point.id];
  expect(state.color).toBe(
    colorFor(calculate(record?.votes), race("us-senate")),
  );
});

test("production bundle renders actual polygons under the nested URL with a local style fixture", async ({
  page,
}) => {
  await page.route(/https:\/\/[^/]*mapbox\.com\//, (route) =>
    route.fulfill({
      json: route.request().url().includes("/styles/v1/")
        ? {
            version: 8,
            sources: {},
            layers: [
              {
                id: "fixture-background",
                type: "background",
                paint: { "background-color": "#eef0ef" },
              },
            ],
          }
        : {},
    }),
  );
  await page.route("**/assets/map-*.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /([A-Za-z_$][\w$]*)\.touchZoomRotate\.disableRotation\(\)/,
      "(window.__testMap=$1,$1.touchZoomRotate.disableRotation())",
    );
    await route.fulfill({ response, body });
  });
  const failed = [];
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(r.url());
  });
  await page.goto("http://127.0.0.1:4177/elections/2026/precincts/index.html");
  await expect(page.locator(".mapboxgl-canvas")).toHaveCount(1);
  await expect(page.locator("#map-status")).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__testMap?.isSourceLoaded("precincts") &&
          window.__testMap.queryRenderedFeatures({ layers: ["precinct-fills"] })
            .length > 0,
      ),
    )
    .toBe(true);

  await expect(page.locator("#legend")).toContainText("SETH BODNAR");
  await select(page, "30005-000001");
  await expect(page.locator("#details tbody tr")).toHaveCount(4);
  expect(failed).toEqual([]);
  await page.screenshot({
    path: "docs/screenshots/nested-production.png",
    fullPage: true,
  });
});

test("benchmark feature state versus resending geometry for race colors", async ({
  page,
}) => {
  await openMap(page);
  const timing = await page.evaluate(async () => {
    const map = window.__testMap;
    const data = await (await fetch("./data/precincts.geojson")).json();
    const measure = async (operation) => {
      const start = performance.now();
      const idle = new Promise((resolve) => map.once("idle", resolve));
      operation();
      map.triggerRepaint();
      await idle;
      return performance.now() - start;
    };
    const state = [],
      setData = [];
    for (let i = 0; i < 3; i++)
      state.push(
        await measure(() => {
          for (const f of data.features)
            map.setFeatureState(
              { source: "precincts", id: f.id },
              { color: i % 2 ? "#a50f15" : "#006d2c" },
            );
        }),
      );
    map.setPaintProperty("precinct-fills", "fill-color", [
      "coalesce",
      ["get", "benchColor"],
      "#d4d4d4",
    ]);
    for (let i = 0; i < 3; i++)
      setData.push(
        await measure(() => {
          map.getSource("precincts").setData({
            ...data,
            features: data.features.map((f) => ({
              ...f,
              properties: {
                ...f.properties,
                benchColor: i % 2 ? "#a50f15" : "#006d2c",
              },
            })),
          });
        }),
      );
    return {
      features: data.features.length,
      stateMilliseconds: state,
      setDataMilliseconds: setData,
    };
  });
  writeFileSync(
    "docs/rendering-benchmark.json",
    JSON.stringify(
      {
        ...timing,
        environment:
          "Local Chromium / actual simplified precincts / local style fixture / 1200×800",
        decision:
          "Feature state retains geometry and avoids the source serialization and tile rebuild required by setData. Timings are local QA observations, not a device performance guarantee.",
      },
      null,
      2,
    ) + "\n",
  );
  expect(timing.features).toBe(728);
});

test("article-width iframe demonstration retains usable controls without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4176/elections/2026/precincts/embed.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.locator("#legend")).toContainText("SETH BODNAR");
  await expect(frame.locator("#details")).toContainText(
    "489,269 candidate votes",
  );
  await expect(frame.locator("#details tbody tr")).toHaveCount(4);
  expect(
    await frame.locator("html").evaluate((e) => e.scrollWidth <= innerWidth),
  ).toBe(true);
  const allocated = await page
    .locator("iframe")
    .evaluate((e) => e.clientHeight);
  const content = await frame.locator("html").evaluate((e) => e.scrollHeight);
  expect(content).toBeLessThanOrEqual(allocated);
});

test("sidebar starts with statewide totals including unmapped votes, selects counties and clears to statewide", async ({
  page,
}) => {
  await openMap(page);
  await expect(page.locator("#details-label")).toHaveText("Statewide results");
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  await expect(page.locator("#details")).toContainText(
    "489,269 candidate votes",
  );
  await page.screenshot({
    path: "docs/screenshots/election-statewide.png",
    fullPage: true,
  });
  await selectCounty(page, "009");
  await expect(page.locator("#details h2")).toHaveText("Carbon County");
  const total = calculate(senate.counties["009"].votes).totalCandidateVotes;
  await expect(page.locator("#details")).toContainText(
    `${total.toLocaleString("en-US")} candidate votes`,
  );
  await page.screenshot({
    path: "docs/screenshots/election-county.png",
    fullPage: true,
  });
  await change(page, "ci-132");
  await expect(page.locator("#details h2")).toHaveText("Carbon County");
  await expect(page.locator("#details")).toContainText("CI-132");
  await page.locator("#close-details").click();
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  await expect(page.locator("#details")).toContainText(
    "481,028 candidate votes",
  );
});

test("county hover only previews the tooltip; selection stays pinned and reset clears it at opening zoom", async ({
  page,
}) => {
  await openMap(page);
  const point = await visiblePoint(page);
  const bounds = await page.locator("#map").boundingBox();
  await page.mouse.move(bounds.x + point.x, bounds.y + point.y);
  await expect(page.locator("#tooltip")).toBeVisible();
  await expect(page.locator("#details-label")).toHaveText("Statewide results");
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  await selectCounty(page, "015");
  await hoverActualFeature(
    page,
    "county",
    counties.features.find((f) => f.properties.FIPS === "079"),
  );
  await expect(page.locator("#tooltip")).toContainText("Prairie County");
  await expect(page.locator("#details h2")).toHaveText("Chouteau County");
  await page.mouse.move(1, 1);
  await expect(page.locator("#details h2")).toHaveText("Chouteau County");
  await expect(page.locator("#reset-map")).toBeVisible();
  await page.locator("#reset-map").click();
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  await expect(page.locator("#close-details")).toBeHidden();
  await expect(page.locator("#reset-map")).toBeHidden();
  expect(
    await page.evaluate(() => window.__testMap.getFilter("county-selected").at(-1)),
  ).toBe("");
});

test("zooming out from a selected precinct shows its county totals", async ({
  page,
}) => {
  await openMap(page);
  await page.evaluate(() =>
    window.__testMap.jumpTo({ center: [-109.3, 47.2], zoom: 7 }),
  );
  await select(page, "30005-000001");
  await expect(page.locator("#details-label")).toHaveText("Precinct results");
  await page.evaluate(() => window.__testMap.jumpTo({ zoom: 4 }));
  await expect(page.locator("#details-label")).toHaveText("County results");
  await expect(page.locator("#details h2")).toHaveText("Blaine County");
  await expect(page.locator("#details")).toContainText(
    `${calculate(senate.counties["005"].votes).totalCandidateVotes.toLocaleString("en-US")} candidate votes`,
  );
});

test("district geography loads only for relevant contests and reservation outlines use a contrasting casing", async ({
  page,
}) => {
  const loaded = [];
  page.on("request", (r) => loaded.push(new URL(r.url()).pathname));
  await openMap(page);
  expect(
    loaded.some(
      (p) => p.endsWith("/districts.geojson") || p.endsWith("/psc.geojson"),
    ),
  ).toBe(false);
  await change(page, "us-house-west");
  await expect
    .poll(() => loaded.some((p) => p.endsWith("/districts.geojson")))
    .toBe(true);
  expect(loaded.some((p) => p.endsWith("/psc.geojson"))).toBe(false);
  expect(
    await page.evaluate(() =>
      window.__testMap.getPaintProperty("reservation-boundaries", "line-color"),
    ),
  ).toBe("#075b60");
  expect(
    await page.evaluate(() =>
      window.__testMap.getPaintProperty(
        "reservation-boundary-casing",
        "line-color",
      ),
    ),
  ).toBe("#ffffff");
});

test("same-feature hover events are coalesced and tooltip content is reused", async ({
  page,
}) => {
  await openMap(page);
  const counts = await page.evaluate(async () => {
    const map = window.__testMap;
    let queries = 0;
    const query = map.queryRenderedFeatures.bind(map);
    map.queryRenderedFeatures = (...args) => {
      queries++;
      return query(...args);
    };
    let mutations = 0;
    const observer = new MutationObserver((records) => {
      mutations += records.filter(
        (r) => r.target.id === "tooltip" && r.addedNodes.length,
      ).length;
    });
    observer.observe(document.querySelector("#tooltip"), { childList: true });
    for (let i = 0; i < 60; i++)
      map.fire("mousemove", {
        point: map.project([-109.3 + i / 100000, 47.2]),
      });
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const first = mutations;
    for (let i = 0; i < 10; i++)
      map.fire("mousemove", {
        point: map.project([-109.3 + i / 100000, 47.2]),
      });
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    observer.disconnect();
    return { queries, first, mutations };
  });
  expect(counts.queries).toBeLessThanOrEqual(2);
  expect(counts.first).toBeGreaterThan(0);
  expect(counts.mutations).toBe(counts.first);
});

async function hoverActualFeature(page, kind, feature, eligible = true) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  const polygons =
    feature.geometry.type === "Polygon"
      ? [feature.geometry.coordinates]
      : feature.geometry.coordinates;
  for (const polygon of polygons)
    for (const ring of polygon)
      for (const [lon, lat] of ring) {
        bounds[0] = Math.min(bounds[0], lon);
        bounds[1] = Math.min(bounds[1], lat);
        bounds[2] = Math.max(bounds[2], lon);
        bounds[3] = Math.max(bounds[3], lat);
      }
  const id = kind === "county" ? feature.properties.FIPS : feature.id;
  const target = await page.evaluate(
    ({ bounds, id, kind }) => {
      const map = window.__testMap,
        a = map.project([bounds[0], bounds[1]]),
        b = map.project([bounds[2], bounds[3]]);
      const box = { left: a.x, top: b.y, right: b.x, bottom: a.y };
      const visible = {
        left: Math.max(20, box.left),
        top: Math.max(75, box.top),
        right: Math.min(map.getCanvas().clientWidth - 20, box.right),
        bottom: Math.min(map.getCanvas().clientHeight - 35, box.bottom),
      };
      for (const fy of [0.5, 0.25, 0.75, 0.1, 0.9])
        for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) {
          const x = visible.left + (visible.right - visible.left) * fx,
            y = visible.top + (visible.bottom - visible.top) * fy;
          const hit = map.queryRenderedFeatures([x, y], {
            layers: [kind === "county" ? "county-hit-areas" : "precinct-fills"],
          })[0];
          if (hit && (kind === "county" ? hit.properties.FIPS : hit.id) === id)
            return { x, y, box };
        }
      return null;
    },
    { bounds, id, kind },
  );
  expect(target).not.toBeNull();
  const stage = await page.locator("#map").boundingBox();
  await page.mouse.move(stage.x + target.x, stage.y + target.y);
  if (!eligible) {
    await expect(page.locator("#tooltip")).toBeHidden();
    return target;
  }
  await expect(page.locator("#tooltip")).toBeVisible();
  const tooltip = await page.locator("#tooltip").boundingBox();
  const box = {
    left: tooltip.x - stage.x,
    top: tooltip.y - stage.y,
    right: tooltip.x - stage.x + tooltip.width,
    bottom: tooltip.y - stage.y + tooltip.height,
  };
  expect(
    box.left >= 8 &&
      box.top >= 8 &&
      box.right <= stage.width - 8 &&
      box.bottom <= stage.height - 8,
  ).toBe(true);
  expect(
    box.right <= target.box.left ||
      box.left >= target.box.right ||
      box.bottom <= target.box.top ||
      box.top >= target.box.bottom,
  ).toBe(true);
  return target;
}

test("tooltip leaves the hovered county and precinct visible; hover outlines are above static boundaries", async ({
  page,
}) => {
  await openMap(page);
  const layers = await page.evaluate(() =>
    window.__testMap.getStyle().layers.map((l) => l.id),
  );
  expect(layers.indexOf("county-selected")).toBeGreaterThan(
    layers.indexOf("county-hover"),
  );
  expect(
    await page.evaluate(() => ({
      hoverColor: window.__testMap.getPaintProperty("county-hover", "line-color"),
      hoverWidth: window.__testMap.getPaintProperty("county-hover", "line-width"),
      selectedColor: window.__testMap.getPaintProperty("county-selected", "line-color"),
      selectedWidth: window.__testMap.getPaintProperty("county-selected", "line-width"),
    })),
  ).toEqual({ hoverColor: "#555555", hoverWidth: 2, selectedColor: "#111111", selectedWidth: 4 });
  for (const hover of [
    "county-hover",
    "precinct-hover",
    "county-selected",
    "precinct-selected",
  ])
    for (const boundary of [
      "county-boundaries",
      "precinct-outlines",
      "reservation-boundaries",
      "state-boundary",
      "contest-congress-outline",
      "contest-psc-outline",
    ])
      expect(layers.indexOf(hover)).toBeGreaterThan(layers.indexOf(boundary));
  const counties = JSON.parse(
    readFileSync("public/data/counties.geojson", "utf8"),
  );
  await selectCounty(page, "015");
  await hoverActualFeature(
    page,
    "county",
    counties.features.find((f) => f.properties.FIPS === "079"),
  );
  await expect(page.locator("#tooltip")).toContainText("Prairie County");
  await expect(page.locator("#details h2")).toHaveText("Chouteau County");
  const coveredCounties = await page.evaluate(() => {
    const tip = document.querySelector("#tooltip").getBoundingClientRect(),
      stage = document.querySelector("#map").getBoundingClientRect();
    return window.__testMap
      .queryRenderedFeatures(
        [
          [tip.left - stage.left, tip.top - stage.top],
          [tip.right - stage.left, tip.bottom - stage.top],
        ],
        { layers: ["county-hit-areas"] },
      )
      .map((f) => f.properties.FIPS);
  });
  expect(coveredCounties).not.toContain("015");
  await page.screenshot({
    path: "docs/screenshots/tooltip-county-placement.png",
    fullPage: true,
  });
  await page.locator("#close-details").click();
  await select(page, "30005-000001");
  await page.evaluate(() =>
    window.__testMap.jumpTo({ center: [-111.0, 47.6], zoom: 7 }),
  );
  await expect
    .poll(() =>
      page.evaluate(() => window.__testMap.isSourceLoaded("precincts")),
    )
    .toBe(true);
  const feature = precincts.features.find(
    (f) =>
      f.properties.county === "Chouteau" &&
      f.properties.resultPrecinct === "CARTER 4",
  );
  await hoverActualFeature(page, "precinct", feature);
  await expect(page.locator("#tooltip")).toContainText("CARTER 4");
  await expect(page.locator("#details h2")).toContainText("Blaine County");
  await expect
    .poll(() =>
      page.evaluate(() => window.__testMap.getFilter("precinct-hover").at(-1)),
    )
    .toBe(feature.id);
  await page.screenshot({
    path: "docs/screenshots/tooltip-precinct-placement.png",
    fullPage: true,
  });
  await page.locator("#reset-map").click();
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  await expect(page.locator("#tooltip")).toBeHidden();
  await expect(page.locator("#close-details")).toBeHidden();
  await expect(page.locator("#reset-map")).toBeHidden();
  await expect(page.locator("#year")).toHaveValue("2026");
  await expect(page.locator("#race")).toHaveValue("us-senate");
  for (const layer of [
    "precinct-selected", "precinct-part-selected", "county-selected",
    "precinct-hover", "precinct-part-hover", "county-hover",
  ])
    expect(
      await page.evaluate((id) => window.__testMap.getFilter(id).at(-1), layer),
    ).toBe("");
  expect(await page.evaluate(() => window.__testMap.getZoom())).toBeCloseTo(
    await page.evaluate(() => window.__testMap.getMinZoom()), 5,
  );
});

test("simplified interface exposes exactly nine contests and no removed controls or masthead", async ({
  page,
}) => {
  await openMap(page);
  await expect(page.locator("#race option")).toHaveCount(9);
  expect(
    await page
      .locator("#race option")
      .evaluateAll((options) => options.map((o) => o.value)),
  ).toEqual([
    "us-senate",
    "us-house-west",
    "us-house-east",
    "ci-132",
    "ci-133",
    "i-194",
    "supreme-court-4",
    "psc-1",
    "psc-5",
  ]);
  await expect(
    page.locator(
      "#race-search, #contest-filter, #county, #precinct, .precinct-controls, header, .masthead",
    ),
  ).toHaveCount(0);
  await expect(page.locator("#map-status")).toBeHidden();
  await expect(page.locator("#legend .state-keys")).not.toContainText(
    "Missing / unverified",
  );
  await expect(page.locator("#legend .state-keys")).not.toContainText(
    "No reported contest",
  );
  await expect(page.locator("#legend .state-keys")).toContainText("Tie");
  await expect(page.locator("#legend .state-keys")).toContainText("Zero votes");
  const reset = page.locator("#reset-map");
  await expect(reset).toHaveText("Reset map");
  await expect(reset).toBeHidden();
  await page.screenshot({
    path: "docs/screenshots/simplified-desktop.png",
    fullPage: true,
  });
  await change(page, "psc-1");
  await expect(page.locator("#details")).toContainText(
    "Public Service Commission 1",
  );
  await expect(page.locator("#race")).toHaveValue("psc-1");
  await expect(page.locator("#source-status")).toContainText("Final canvass");
});

for (const width of [390, 1200])
  test(`minimum zoom is the fitted opening zoom at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await openMap(page);
    const reset = page.locator("#reset-map");
    await expect(reset).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(() =>
          Math.abs(window.__testMap.getZoom() - window.__testMap.getMinZoom()),
        ),
      )
      .toBeLessThan(0.00001);
    const floor = await page.evaluate(() => window.__testMap.getMinZoom());
    if (width === 390) {
      await expect(page.locator("#map-status")).toBeHidden();
      await page.screenshot({
        path: "docs/screenshots/simplified-mobile.png",
        fullPage: true,
      });
    }
    await expect(
      page.getByRole("button", { name: "Zoom out", exact: true }),
    ).toBeDisabled();
    await page.evaluate(() => window.__testMap.jumpTo({ zoom: 0 }));
    expect(await page.evaluate(() => window.__testMap.getZoom())).toBeCloseTo(
      floor,
      5,
    );
    await page.locator(".mapboxgl-canvas").focus();
    await page.keyboard.press("-");
    await expect
      .poll(() => page.evaluate(() => window.__testMap.getZoom()))
      .toBeCloseTo(floor, 5);
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => window.__testMap.getZoom()))
      .toBeGreaterThan(floor);
    await expect(reset).toBeVisible();
    const buttonBounds = await reset.boundingBox();
    const mapBounds = await page.locator(".map-viewport").boundingBox();
    expect(buttonBounds.x).toBeCloseTo(mapBounds.x + 10, 0);
    expect(buttonBounds.y).toBeCloseTo(mapBounds.y + 10, 0);
    await page.getByRole("button", { name: "Reset map" }).click();
    await expect
      .poll(() => page.evaluate(() => window.__testMap.getZoom()))
      .toBeCloseTo(floor, 5);
    await expect(reset).toBeHidden();
  });

test("minimum zoom refits when the embed changes width", async ({ page }) => {
  await openMap(page);
  const desktop = await page.evaluate(() => window.__testMap.getMinZoom());
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => window.__testMap.getMinZoom()))
    .toBeLessThan(desktop);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Math.abs(window.__testMap.getZoom() - window.__testMap.getMinZoom()),
      ),
    )
    .toBeLessThan(0.00001);
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect
    .poll(() => page.evaluate(() => window.__testMap.getMinZoom()))
    .toBeCloseTo(desktop, 4);
});

const historyIndex = (year) =>
  JSON.parse(readFileSync(`public/data/history/${year}/races.json`, "utf8"));
const historyResults = (year, id) =>
  JSON.parse(
    readFileSync(`public/data/history/${year}/results/${id}.json`, "utf8"),
  );
async function changeYear(page, year) {
  await page.locator("#year").selectOption(String(year));
  await expect(page.locator("#legend")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("#status")).toBeHidden();
  await expect(page.locator("#source-status")).toContainText(String(year));
}

test("year comparison loads historical data on demand, keeps the county and camera, and reuses one map", async ({
  page,
}) => {
  const historicalRequests = [];
  page.on("request", (r) => {
    if (r.url().includes("/data/history/")) historicalRequests.push(r.url());
  });
  await openMap(page);
  expect(historicalRequests).toEqual([]);
  await expect(page.locator("#year option")).toHaveText(["2026", "2024"]);
  await selectCounty(page, "005");
  const camera = await page.evaluate(() => ({
    center: window.__testMap.getCenter().toArray(),
    zoom: window.__testMap.getZoom(),
  }));
  await changeYear(page, 2024);
  await expect(page.locator("#race")).toHaveValue("us-senate");
  await expect(page.locator("#details h2")).toHaveText("Blaine County");
  await expect(page.locator("#details")).toContainText("JON TESTER");
  await expect(page.locator("#details")).not.toContainText("KURT ALME");
  const expected = historyResults(2024, "us-senate").counties["005"];
  for (const candidate of historyIndex(2024).races.find(
    (r) => r.id === "us-senate",
  ).candidates) {
    const count = expected.votes.find(
      (v) => v.candidateId === candidate.id,
    ).votes;
    await expect(
      page.locator("#details tr").filter({ hasText: candidate.label }),
    ).toContainText(count.toLocaleString("en-US"));
  }
  expect(
    await page.evaluate(() => ({
      center: window.__testMap.getCenter().toArray(),
      zoom: window.__testMap.getZoom(),
    })),
  ).toEqual(camera);
  expect(await page.evaluate(() => window.__mapInstances)).toBe(1);
  expect(
    await page.evaluate(
      () => window.__testMap.getSource("precincts")._data.features.length,
    ),
  ).toBe(727);
  const historicalRace = await page.locator("#race").inputValue();
  await page.locator("#reset-map").click();
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  await expect(page.locator("#year")).toHaveValue("2024");
  await expect(page.locator("#race")).toHaveValue(historicalRace);
  await expect
    .poll(() => page.evaluate(() => window.__testMap.isMoving()))
    .toBe(false);
  await page.screenshot({
    path: "docs/screenshots/comparison-2024-desktop.png",
    fullPage: true,
  });
  await changeYear(page, 2026);
  await expect(page.locator("#details")).toContainText("KURT ALME");
  await expect(page.locator("#details")).not.toContainText("JON TESTER");
  expect(
    await page.evaluate(
      () => window.__testMap.getSource("precincts")._data.features.length,
    ),
  ).toBe(728);
});

test("2026 defaults on phones and 2024 uses its own precinct geometry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMap(page);
  await expect(page.locator("#year")).toHaveValue("2026");
  await expect(page.locator("#year option")).toHaveText(["2026", "2024"]);
  await change(page, "us-house-east");
  const before = await page.evaluate(() => window.__testMap.getZoom());
  await changeYear(page, 2024);
  await expect(page.locator("#race")).toHaveValue("us-house-east");
  await expect(page.locator("#details")).toContainText("TROY DOWNING");
  expect(
    await page.evaluate(
      () => window.__testMap.getSource("precincts")._data.features.length,
    ),
  ).toBe(727);
  expect(await page.evaluate(() => window.__testMap.getZoom())).toBe(before);
  await page.screenshot({
    path: "docs/screenshots/comparison-2024-mobile.png",
    fullPage: true,
  });
  await changeYear(page, 2026);
  expect(
    await page.evaluate(
      () => window.__testMap.getSource("precincts")._data.features.length,
    ),
  ).toBe(728);
  expect(await page.evaluate(() => window.__mapInstances)).toBe(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("historical precinct selection uses historical votes, clears to county on year change, and supports ballot and court colors", async ({
  page,
}) => {
  await openMap(page);
  await changeYear(page, 2024);
  const geo = JSON.parse(
    readFileSync("public/data/history/2024/precincts.geojson", "utf8"),
  );
  const feature = geo.features.find(
    (f) =>
      f.properties.countyFips === "001" && f.properties.NUMBER === "000001",
  );
  await selectMapFeature(page, "precinct", feature);
  const data = historyResults(2024, "us-senate").records[feature.id];
  for (const candidate of historyIndex(2024).races.find(
    (r) => r.id === "us-senate",
  ).candidates) {
    const votes = data.votes.find((v) => v.candidateId === candidate.id).votes;
    await expect(
      page.locator("#details tr").filter({ hasText: candidate.label }),
    ).toContainText(votes.toLocaleString("en-US"));
  }
  for (const id of ["ci-128", "supreme-court-chief", "psc-3"]) {
    await change(page, id);
    const race = historyIndex(2024).races.find((r) => r.id === id),
      result = historyResults(2024, id).records[feature.id];
    const color = colorFor(
      { ...calculate(result.votes), status: result.status },
      race,
    );
    expect(
      await page.evaluate(
        (id) =>
          window.__testMap.getFeatureState({ source: "precincts", id }).color,
        feature.id,
      ),
    ).toBe(color);
  }
  // Current district boundaries must never be drawn over a historical election.
  expect(
    await page.evaluate(
      () => window.__testMap.getFilter("contest-psc-outline")[2],
    ),
  ).toBe("");
  await changeYear(page, 2026);
  await expect(page.locator("#details h2")).toHaveText("Beaverhead County");
  expect(
    await page.evaluate(
      () => window.__testMap.getFilter("precinct-selected")[2],
    ),
  ).toBe("");
  await expect(page.locator("#methodology")).toHaveCount(0);
});

test("rapid election changes cannot display a slower old year or cached candidate set", async ({
  page,
}) => {
  await openMap(page);
  await page.route("**/data/history/2024/races.json", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await page.locator("#year").selectOption("2024");
  await page.locator("#year").selectOption("2026");
  await expect(page.locator("#legend")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("#details")).toContainText("KURT ALME");
  await page.waitForTimeout(800);
  await expect(page.locator("#year")).toHaveValue("2026");
  await expect(page.locator("#race option")).toHaveCount(9);
  await changeYear(page, 2026);
  await change(page, "us-senate");
  await expect(page.locator("#details")).toContainText("KURT ALME");
  await expect(page.locator("#details")).not.toContainText("JON TESTER");
  expect(await page.evaluate(() => window.__mapInstances)).toBe(1);
});

test("historical loading failures remove old vote counts and allow a retry", async ({
  page,
}) => {
  await openMap(page);
  await page.route("**/data/history/2024/races.json", (route) =>
    route.fulfill({ json: { schemaVersion: 99 } }),
  );
  await page.locator("#year").selectOption("2024");
  await expect(page.locator("#status")).toContainText(
    "contest index is missing or invalid",
  );
  await expect(page.locator("#details")).not.toContainText("KURT ALME");
  await expect(page.locator("#race")).toBeDisabled();
  await page.unroute("**/data/history/2024/races.json");
  await changeYear(page, 2024);
  await expect(page.locator("#details")).toContainText("JON TESTER");
});

test("historical year assets work under the production nested path without a token", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4176/elections/2026/precincts/index.html");
  await expect(page.locator("#race")).toBeEnabled();
  await changeYear(page, 2024);
  await expect(page.locator("#details")).toContainText("JON TESTER");
  await changeYear(page, 2026);
  await expect(page.locator("#details")).toContainText("KURT ALME");
  await expect(page.locator("#source-status")).toContainText("Final canvass");
});

const partAudit = JSON.parse(
  readFileSync("sources/geometry/congressional-parts-audit.json", "utf8"),
);
async function frameSplit(page, year = 2026) {
  const yearRoot =
    year === 2026 ? "public/data" : `public/data/history/${year}`;
  const all = JSON.parse(readFileSync(`${yearRoot}/precincts.geojson`, "utf8"));
  const id = partAudit.years.find((y) => y.year === year).parentId;
  const f = all.features.find((f) => f.id === id);
  const xy =
    f.geometry.type === "Polygon"
      ? f.geometry.coordinates.flat()
      : f.geometry.coordinates.flat(2);
  const bounds = [
    [Math.min(...xy.map((p) => p[0])), Math.min(...xy.map((p) => p[1]))],
    [Math.max(...xy.map((p) => p[0])), Math.max(...xy.map((p) => p[1]))],
  ];
  await page.evaluate((bounds) => {
    const m = window.__testMap;
    const c = m.cameraForBounds(bounds, { padding: 70 });
    m.jumpTo({ ...c, zoom: Math.max(7, c.zoom) });
  }, bounds);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__testMap.loaded() &&
          window.__testMap.isSourceLoaded("congressional-parts"),
      ),
    )
    .toBe(true);
}
async function visiblePartAt(page, year, district) {
  const coordinate = partAudit.years
    .find((y) => y.year === year)
    .parts.find((p) => p.district === district).pointOnSurface;
  return page.evaluate(
    (coordinate) =>
      window.__testMap
        .queryRenderedFeatures(window.__testMap.project(coordinate), {
          layers: ["precinct-part-fills"],
        })
        .map((f) => f.properties.district),
    coordinate,
  );
}
test("clipped fill and selection switch sides without coloring the other portion, then restore the whole precinct for statewide races", async ({
  page,
}) => {
  await openMap(page);
  await select(page, "30073-000035");
  await change(page, "us-house-west");
  await frameSplit(page);
  await expect.poll(() => visiblePartAt(page, 2026, "1")).toEqual(["1"]);
  await expect.poll(() => visiblePartAt(page, 2026, "2")).toEqual([]);
  expect(
    await page.evaluate(
      () => window.__testMap.getFilter("precinct-selected")[2],
    ),
  ).toBe("");
  expect(
    await page.evaluate(
      () => window.__testMap.getFilter("precinct-part-selected")[2],
    ),
  ).toBe("30073-000035-cd1");
  await page.screenshot({
    path: "docs/screenshots/valier-district-1.png",
    fullPage: true,
  });
  await change(page, "us-house-east");
  await expect.poll(() => visiblePartAt(page, 2026, "2")).toEqual(["2"]);
  await expect.poll(() => visiblePartAt(page, 2026, "1")).toEqual([]);
  await expect(page.locator("#details")).toContainText(
    "Congressional District 2 portion only",
  );
  expect(
    await page.evaluate(
      () => window.__testMap.getFilter("precinct-part-selected")[2],
    ),
  ).toBe("30073-000035-cd2");
  await page.screenshot({
    path: "docs/screenshots/valier-district-2.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await frameSplit(page);
  await expect(page.locator("#details")).toContainText(
    "Congressional District 2 portion only",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "docs/screenshots/valier-district-2-mobile.png",
    fullPage: true,
  });
  await change(page, "us-senate");
  await expect.poll(() => visiblePartAt(page, 2026, "1")).toEqual([]);
  await expect.poll(() => visiblePartAt(page, 2026, "2")).toEqual([]);
  expect(
    await page.evaluate(
      () =>
        window.__testMap.getFeatureState({
          source: "precincts",
          id: "30073-000035",
        }).color,
    ),
  ).not.toBe("#fafafa");
  expect(
    await page.evaluate(
      () => window.__testMap.getFilter("precinct-selected")[2],
    ),
  ).toBe("30073-000035");
});
test("synthetic opposite-party winner colors its own clipped district only and the other side stays ineligible", async ({
  page,
}) => {
  const synthetic = structuredClone(readResults("us-house-west"));
  const meta = race("us-house-west");
  const r = synthetic.records["30073-000035"];
  for (const v of r.votes)
    v.votes =
      meta.candidates.find((c) => c.id === v.candidateId).party === "Democrat"
        ? 1000
        : 1;
  r.totalCandidateVotes = r.votes.reduce((s, v) => s + v.votes, 0);
  await page.route("**/data/results/us-house-west.json", (route) =>
    route.fulfill({ json: synthetic }),
  );
  await openMap(page);
  await change(page, "us-house-west");
  await frameSplit(page);
  expect(
    await page.evaluate(
      () =>
        window.__testMap.getFeatureState({
          source: "congressional-parts",
          id: "30073-000035-cd1",
        }).color,
    ),
  ).toBe("#08519c");
  expect(
    await page.evaluate(
      () =>
        window.__testMap.getFeatureState({
          source: "precincts",
          id: "30073-000035",
        }).color,
    ),
  ).toBe("#fafafa");
  await expect.poll(() => visiblePartAt(page, 2026, "1")).toEqual(["1"]);
  await expect.poll(() => visiblePartAt(page, 2026, "2")).toEqual([]);
  await change(page, "us-house-east");
  const data = readResults("us-house-east").records["30073-000035"];
  const expected = colorFor(calculate(data.votes), race("us-house-east"));
  expect(
    await page.evaluate(
      () =>
        window.__testMap.getFeatureState({
          source: "congressional-parts",
          id: "30073-000035-cd2",
        }).color,
    ),
  ).toBe(expected);
});
test("historical congressional portions are year-specific and clipping files load only on demand", async ({
  page,
}) => {
  const requests = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/congressional-parts.geojson"))
      requests.push(r.url());
  });
  await openMap(page);
  expect(requests).toEqual([]);
  await changeYear(page, 2024);
  expect(requests).toEqual([]);
  await change(page, "us-house-west");
  await frameSplit(page, 2024);
  await expect.poll(() => visiblePartAt(page, 2024, "1")).toEqual(["1"]);
  await change(page, "us-house-east");
  expect(requests).toHaveLength(1);
  await changeYear(page, 2026);
  await frameSplit(page, 2026);
  await expect.poll(() => visiblePartAt(page, 2026, "2")).toEqual(["2"]);
  expect(requests).toHaveLength(2);
  expect(await page.evaluate(() => window.__mapInstances)).toBe(1);
});

test("hover and click use the clipped portion, with no selectable result on its opposite side", async ({
  page,
}) => {
  await openMap(page);
  await change(page, "us-house-west");
  await frameSplit(page);
  async function target(district) {
    const coord = partAudit.years
      .find((y) => y.year === 2026)
      .parts.find((p) => p.district === district).pointOnSurface;
    const p = await page.evaluate((coord) => {
      const p = window.__testMap.project(coord);
      return { x: p.x, y: p.y };
    }, coord);
    const box = await page.locator(".mapboxgl-canvas").boundingBox();
    return { x: box.x + p.x, y: box.y + p.y };
  }
  const active = await target("1");
  await page.mouse.move(active.x, active.y);
  await expect(page.locator("#tooltip")).toBeVisible();
  await expect(page.locator("#tooltip")).toContainText(
    "Congressional District 1 portion only",
  );
  expect(
    await page.evaluate(() => window.__testMap.getFilter("precinct-hover")[2]),
  ).toBe("");
  expect(
    await page.evaluate(
      () => window.__testMap.getFilter("precinct-part-hover")[2],
    ),
  ).toBe("30073-000035-cd1");
  await page.mouse.click(active.x, active.y);
  await expect(page.locator("#details")).toContainText("181 candidate votes");
  await page.locator("#close-details").click();
  const outside = await target("2");
  await page.mouse.move(outside.x, outside.y);
  await expect(page.locator("#tooltip")).toBeHidden();
  await page.mouse.click(outside.x, outside.y);
  await expect(page.locator("#close-details")).toBeHidden();
});
test("invalid clipped geometry clears the old result and can retry without painting a whole split precinct", async ({
  page,
}) => {
  await openMap(page);
  await page.route("**/data/congressional-parts.geojson", (route) =>
    route.fulfill({ json: { type: "FeatureCollection", features: [] } }),
  );
  await page.locator("#race").selectOption("us-house-west");
  await expect(page.locator("#status")).toContainText(
    "Boundary data is empty or malformed",
  );
  await expect(page.locator("#details")).not.toContainText("SETH BODNAR");
  await page.unroute("**/data/congressional-parts.geojson");
  await change(page, "us-senate");
  await change(page, "us-house-west");
  await frameSplit(page);
  await expect.poll(() => visiblePartAt(page, 2026, "1")).toEqual(["1"]);
});

for (const width of [390, 1200])
  test(`panning stays within the opening extent at ${width}px, including keyboard, zoom and resize`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openMap(page);
    const initial = await page.evaluate(() => ({
      bounds: window.__testMap.getBounds().toArray(),
      center: window.__testMap.getCenter().toArray(),
      zoom: window.__testMap.getZoom(),
    }));
    const max = await page.evaluate(() =>
      window.__testMap.getMaxBounds().toArray(),
    );
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++)
        expect(max[i][j]).toBeCloseTo(initial.bounds[i][j], 6);
    await page.locator(".mapboxgl-canvas").focus();
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"])
      await page.keyboard.press(key);
    await expect
      .poll(() => page.evaluate(() => window.__testMap.isMoving()))
      .toBe(false);
    const center = await page.evaluate(() =>
      window.__testMap.getCenter().toArray(),
    );
    expect(center[0]).toBeCloseTo(initial.center[0], 5);
    expect(center[1]).toBeCloseTo(initial.center[1], 5);
    // Attempting to pan the locked overview must not stop later responsive fitting.
    await page.setViewportSize({
      width: width === 390 ? 1200 : 390,
      height: 844,
    });
    await expect
      .poll(() =>
        page.evaluate(() =>
          Math.abs(window.__testMap.getZoom() - window.__testMap.getMinZoom()),
        ),
      )
      .toBeLessThan(1e-5);
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => page.evaluate(() => window.__testMap.getZoom()))
      .toBeCloseTo(initial.zoom, 5);

    await page.evaluate(() => {
      const m = window.__testMap;
      m.jumpTo({ zoom: m.getMinZoom() + 2 });
    });
    for (const point of [
      [0, 0],
      [-150, 70],
      [-70, 15],
    ]) {
      await page.evaluate(
        (center) => window.__testMap.jumpTo({ center }),
        point,
      );
      const b = await page.evaluate(() =>
        window.__testMap.getBounds().toArray(),
      );
      expect(b[0][0]).toBeGreaterThanOrEqual(initial.bounds[0][0] - 1e-6);
      expect(b[0][1]).toBeGreaterThanOrEqual(initial.bounds[0][1] - 1e-6);
      expect(b[1][0]).toBeLessThanOrEqual(initial.bounds[1][0] + 1e-6);
      expect(b[1][1]).toBeLessThanOrEqual(initial.bounds[1][1] + 1e-6);
    }
    // Extreme out-of-bounds moves can already restore the opening camera.
    // Move away again before exercising the conditional reset control.
    await page.evaluate(() => {
      const m = window.__testMap;
      m.jumpTo({ zoom: m.getMinZoom() + 1 });
    });
    await expect(page.locator("#reset-map")).toBeVisible();
    await page.getByRole("button", { name: "Reset map" }).click();
    await expect
      .poll(() => page.evaluate(() => window.__testMap.getZoom()))
      .toBeCloseTo(initial.zoom, 5);
    await page.setViewportSize({
      width: width === 390 ? 1200 : 390,
      height: 844,
    });
    await expect
      .poll(() =>
        page.evaluate(() =>
          Math.abs(window.__testMap.getZoom() - window.__testMap.getMinZoom()),
        ),
      )
      .toBeLessThan(1e-5);
    const after = await page.evaluate(() => ({
      max: window.__testMap.getMaxBounds().toArray(),
      visible: window.__testMap.getBounds().toArray(),
    }));
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++)
        expect(after.max[i][j]).toBeCloseTo(after.visible[i][j], 5);
  });


for (const query of ["", "?strip-styles=1", "?lazy=1", "?lazy=1&strip-styles=1"])
test(`Newspack embed sizes correctly with CMS overrides ${query}`, async ({ page }) => {
  // Separate server ports exercise the production cross-origin messaging path.
  await page.goto(`http://127.0.0.1:4177/newspack-embed-test${query}`);
  const iframe = page.locator("iframe");
  const graphic = page.frameLocator("iframe");
  await expect(graphic.locator("#source-status")).toContainText("Final canvass");
  await expect(graphic.locator("footer p").last()).toHaveText("Graphic: Jacob Olness / MTFP");
  for (const width of [1200, 390, 1200]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => {
      const actual = (await iframe.boundingBox()).height;
      const content = await graphic.locator("#app").evaluate((app) => Math.ceil(app.getBoundingClientRect().bottom + window.scrollY));
      return Math.abs(actual - content);
    }).toBeLessThanOrEqual(1);
    await expect.poll(async () => (await iframe.boundingBox()).width)
      .toBe(width >= 900 ? Math.min(1200, width - 32) : width);
    const box = await iframe.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    await expect.poll(() => graphic.locator("body").evaluate(() =>
      document.documentElement.scrollHeight - document.documentElement.clientHeight,
    )).toBeLessThanOrEqual(1);
  }
  await graphic.locator("#race").selectOption("us-senate");
  await expect(graphic.locator("#legend")).toContainText("SETH BODNAR");
  await expect.poll(async () => {
    const actual = (await iframe.boundingBox()).height;
    const content = await graphic.locator("#app").evaluate((app) => Math.ceil(app.getBoundingClientRect().bottom + window.scrollY));
    return Math.abs(actual - content);
  }).toBeLessThanOrEqual(1);
});

test("district tooltips hide outside counties and precincts and return for statewide contests", async ({ page }) => {
  await openMap(page);
  const county = counties.features.find((f) => f.properties.FIPS === "005");
  await hoverActualFeature(page, "county", county);
  await change(page, "us-house-west");
  const insideCounty = counties.features.find((f) => f.properties.FIPS === "029");
  await hoverActualFeature(page, "county", insideCounty);
  expect(await page.evaluate(() => window.__testMap.getFilter("county-hover").at(-1)))
    .toBe("029");
  await hoverActualFeature(page, "county", county, false);
  expect(await page.evaluate(() => window.__testMap.getFilter("county-hover").at(-1)))
    .toBe("");
  expect(await page.locator(".mapboxgl-canvas").evaluate((canvas) => canvas.style.cursor))
    .toBe("");
  await change(page, "us-senate");
  await hoverActualFeature(page, "county", county);
  expect(await page.evaluate(() => window.__testMap.getFilter("county-hover").at(-1)))
    .toBe("005");

  const feature = precincts.features.find((f) => f.id === "30005-000001");
  await select(page, feature.id);
  await hoverActualFeature(page, "precinct", feature);
  await change(page, "us-house-west");
  await hoverActualFeature(page, "precinct", feature, false);
  await change(page, "psc-1");
  await hoverActualFeature(page, "precinct", feature);
  await change(page, "us-senate");
  await hoverActualFeature(page, "precinct", feature);
});


for (const id of ["30005-000001", "30073-000019"])
test(`inactive precinct ${id} ignores clicks and keyboard selection`, async ({ page }) => {
  await openMap(page);
  const feature = precincts.features.find((f) => f.id === id);
  // Start on an eligible race to frame and center this precise polygon.
  await select(page, id);
  await page.locator("#close-details").click();
  await change(page, "us-house-west");
  const point = await hoverActualFeature(page, "precinct", feature, false);
  const canvas = page.locator(".mapboxgl-canvas");
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + point.x, box.y + point.y);
  await expect(page.locator("#close-details")).toBeHidden();
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  expect(await page.evaluate(() => window.__testMap.getFilter("precinct-selected").at(-1))).toBe("");
  expect(await page.evaluate(() => window.__testMap.getFilter("precinct-hover").at(-1))).toBe("");
  await canvas.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(page.locator("#close-details")).toBeHidden();
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  expect(await page.evaluate(() => window.__testMap.getFilter("precinct-selected").at(-1))).toBe("");
  await change(page, "us-house-east");
  await select(page, id);
  await expect(page.locator("#details h2")).toContainText(feature.properties.county);
});

test("inactive counties ignore clicks and keyboard selection without replacing active results", async ({ page }) => {
  await openMap(page);
  await change(page, "us-house-west");
  const outside = counties.features.find((f) => f.properties.FIPS === "005");
  const target = await hoverActualFeature(page, "county", outside, false);
  const canvas = page.locator(".mapboxgl-canvas");
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + target.x, box.y + target.y);
  await expect(page.locator("#close-details")).toBeHidden();
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
  expect(await page.evaluate(() => window.__testMap.getFilter("county-selected").at(-1))).toBe("");

  await selectCounty(page, "029");
  await expect(page.locator("#details h2")).toHaveText("Flathead County");
  const nextTarget = await hoverActualFeature(page, "county", outside, false);
  await page.mouse.click(box.x + nextTarget.x, box.y + nextTarget.y);
  await expect(page.locator("#details h2")).toHaveText("Flathead County");
  expect(await page.evaluate(() => window.__testMap.getFilter("county-selected").at(-1))).toBe("029");

  // Put the same inactive county under the keyboard crosshair.
  await page.evaluate((point) => {
    const map = window.__testMap;
    map.jumpTo({ center: map.unproject([point.x, point.y]) });
  }, nextTarget);
  await canvas.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#details h2")).toHaveText("Flathead County");
  expect(await page.evaluate(() => window.__testMap.getFilter("county-selected").at(-1))).toBe("029");

  await change(page, "us-senate");
  await selectCounty(page, "005");
  await expect(page.locator("#details h2")).toHaveText("Blaine County");
});
