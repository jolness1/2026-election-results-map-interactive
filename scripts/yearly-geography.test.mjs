import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
test("publication exposes 2026 by default and 2024 only, without shipping 2022 results", () => {
  const index = read("public/data/years.json");
  assert.equal(index.defaultYear, "2026");
  assert.deepEqual(
    index.years.map((y) => y.id),
    ["2026", "2024"],
  );
  assert.equal(existsSync("public/data/history/2022"), false);
  assert.equal(existsSync("sources/final-results/2022-general.csv"), true);
});
for (const [year, path, count] of [
  [2024, "sources/history/2024/precincts.geojson", 727],
  [2026, "sources/geometry/prepared/precincts.geojson", 728],
])
  test(`${year} output retains its own audited geometry for every precinct, including congressional parts`, () => {
    const root = year === 2026 ? "public/data" : `public/data/history/${year}`;
    const source = read(path),
      output = read(`${root}/precincts.geojson`);
    assert.equal(output.features.length, count);
    const key = (f) =>
      JSON.stringify([f.properties.COUNTYFP20, f.properties.NUMBER]);
    const originals = new Map(source.features.map((f) => [key(f), f]));
    for (const f of output.features)
      assert.deepEqual(f.geometry, originals.get(key(f)).geometry);
    const p = read(`${root}/provenance.json`);
    assert.equal(
      p.geometry.sha256,
      createHash("sha256").update(readFileSync(path)).digest("hex"),
    );
    const parts = read(`${root}/congressional-parts.geojson`);
    assert.ok(parts.features.every((f) => f.properties.year === year));
    assert.equal(
      output.features.some((f) => f.properties.NAME === "TOWN OF REXFORD 3"),
      year === 2026,
    );
  });
test("geometry comparison distinguishes year-specific changes from small generalization shifts", () => {
  const report = read("docs/precinct-2024-2026-comparison.json");
  for (const input of Object.values(report.inputs))
    assert.equal(
      input.sha256,
      createHash("sha256").update(readFileSync(input.path)).digest("hex"),
    );
  assert.equal(report.commonFeatures, 727);
  assert.equal(report.added2026.length, 1);
  assert.equal(report.added2026[0].name, "TOWN OF REXFORD 3");
  assert.ok(report.materialReviewFlags.length > 0);
});
