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
async function openMap(page) {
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
}
async function select(page, id) {
  const f = precincts.features.find((f) => f.id === id);
  await page.locator("#county").selectOption(f.properties.countyFips);
  await page.locator("#precinct").selectOption(id);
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
  await openMap(page);
  await expect(page.locator("#race")).toHaveValue("us-senate");
  await expect(page.locator("#legend")).toContainText("SETH BODNAR");
  await expect(page.locator("#legend")).toContainText("percentage points");
  const id = Object.keys(senate.records)[0];
  const expected = colorFor(
    calculate(senate.records[id].votes),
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
  await expect(page.locator("#precinct")).toHaveValue(point.id);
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
  await expect(page.locator("#details")).toContainText("zero candidate votes");
  await expect(page.locator("#details")).not.toContainText("NaN");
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
  await expect(page.locator('#race option[value="HD-30"]')).toHaveJSProperty(
    "disabled",
    true,
  );
});
test("keyboard selection, dismissal, search and map navigation are accessible", async ({
  page,
}) => {
  await openMap(page);
  await page.locator("#race-search").fill("ci-132");
  await expect(page.locator("#race option")).toHaveCount(2);
  await page.locator("#race-search").fill("");
  await page.locator("#county").focus();
  await page.locator("#county").selectOption("005");
  await page.keyboard.press("Tab");
  await expect(page.locator("#precinct")).toBeFocused();
  await page.locator("#precinct").selectOption({ index: 1 });
  await expect(page.locator("#close-details")).toBeVisible();
  await page.locator("#details").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("#close-details")).toBeHidden();
  await expect(page.locator("#county")).toBeFocused();
  const before = await page.evaluate(() => window.__testMap.getCenter().lng);
  await page.locator(".mapboxgl-canvas").focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => page.evaluate(() => window.__testMap.getCenter().lng))
    .not.toBe(before);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.getByRole("button", { name: "Reset to Montana" }).click();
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
  await select(page, "30005-000001");
  await expect(page.locator("#details tbody tr")).toHaveCount(4);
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
  await select(page, "30005-000001");
  await expect(page.locator("#details tbody tr")).toHaveCount(4);
});

test("split congressional precinct keeps counts but does not color an unverified district portion", async ({
  page,
}) => {
  await openMap(page);
  await select(page, "30073-000035");
  await change(page, "us-house-west");
  await expect(page.locator("#details")).toContainText(
    "both congressional districts",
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
  ).toBe("#d4d4d4");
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
  await frame.locator("#county").selectOption("005");
  await frame.locator("#precinct").selectOption("30005-000001");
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
  await page.locator("#county").selectOption("009");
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

test("overview hover previews county results in the sidebar and leaving restores statewide totals", async ({
  page,
}) => {
  await openMap(page);
  const point = await visiblePoint(page);
  const bounds = await page.locator("#map").boundingBox();
  await page.mouse.move(bounds.x + point.x, bounds.y + point.y);
  await expect(page.locator("#details-label")).toHaveText("County results");
  await expect(page.locator("#details h2")).toContainText("County");
  await page.mouse.move(1, 1);
  await expect(page.locator("#details h2")).toHaveText("Montana totals");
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
