import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { validateDistrictParts } from "../src/data/load.js";
import { presentation } from "../src/ui/results.js";
import { colorFor, states } from "../src/election/colors.js";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const audit = read("sources/geometry/congressional-parts-audit.json");
test("audited intersections retain full precinct coverage with no overlap or district leakage for every year", () => {
  assert.ok(audit.passed);
  assert.equal(
    audit.districtSha256,
    sha(gunzipSync(readFileSync(audit.districtSource))),
  );
  assert.equal(
    audit.scriptSha256,
    sha(readFileSync("scripts/prepare-congressional-parts.py")),
  );
  for (const a of audit.years) {
    assert.equal(a.precinctSha256, sha(readFileSync(a.precinctSource)));
    assert.equal(a.outputSha256, sha(readFileSync(a.output)));
    assert.equal(a.overlapSqMeters, 0);
    assert.equal(a.uncoveredSqMeters, 0);
    assert.deepEqual(
      a.parts.map((p) => p.district),
      ["1", "2"],
    );
    for (const p of a.parts) {
      assert.ok(p.areaSqKm > 0);
      assert.equal(p.outsidePrecinctSqMeters, 0);
      assert.equal(p.outsideDistrictSqMeters, 0);
    }
  }
});
for (const year of [2022, 2024, 2026])
  test(`${year}: district portions join only to their parent and district-specific results, without duplicating votes`, () => {
    const base = year === 2026 ? "public/data" : `public/data/history/${year}`;
    const parts = read(`${base}/congressional-parts.geojson`),
      geo = read(`${base}/precincts.geojson`),
      index = read(`${base}/races.json`);
    const ids = new Set(geo.features.map((f) => f.id));
    const parent = parts.features[0].properties.parentId;
    for (const id of ["us-house-west", "us-house-east"]) {
      const race = index.races.find((r) => r.id === id),
        data = read(`${base}/${race.resultsPath}`),
        record = data.records[parent];
      validateDistrictParts(parts, race, data, ids);
      assert.equal(
        record.districtPartId,
        `${parent}-cd${race.congressionalDistrict}`,
      );
      const result = presentation(
        record,
        geo.features.find((f) => f.id === parent),
        race,
      );
      assert.notEqual(result.status, "split");
      assert.equal(result.totalCandidateVotes, record.totalCandidateVotes);
      assert.notEqual(colorFor(result, race), states.split);
      const wrong = structuredClone(data);
      wrong.records[parent].districtPartId =
        `${parent}-cd${race.congressionalDistrict === "1" ? "2" : "1"}`;
      assert.throws(
        () => validateDistrictParts(parts, race, wrong, ids),
        /wrong congressional/,
      );
    }
  });
test("clipping exposes different party leaders but never overrides ties, zero or incomplete results", () => {
  const race = {
      candidates: [
        { id: "d", palette: "D" },
        { id: "r", palette: "R" },
      ],
    },
    feature = { properties: { resultPrecinct: "35" } };
  const make = (d, r) => ({
    status: "split",
    districtPartId: "p-cd1",
    votes: [
      { candidateId: "d", votes: d },
      { candidateId: "r", votes: r },
    ],
  });
  assert.equal(
    colorFor(presentation(make(70, 30), feature, race), race),
    "#2171b5",
  );
  assert.equal(
    colorFor(presentation(make(30, 70), feature, race), race),
    "#cb181d",
  );
  assert.equal(presentation(make(0, 0), feature, race).status, "zero");
  assert.equal(presentation(make(50, 50), feature, race).status, "tie");
  assert.equal(
    presentation({ ...make(70, 30), status: "incomplete" }, feature, race)
      .status,
    "incomplete",
  );
  assert.equal(
    presentation({ ...make(70, 30), districtPartId: undefined }, feature, race)
      .status,
    "split",
  );
});
