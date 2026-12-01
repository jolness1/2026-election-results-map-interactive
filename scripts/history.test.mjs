import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  historicalName,
  validateHistoricalRows,
  joinHistorical,
  reconcileHistorical,
} from "./history-lib.mjs";
import { validateYears } from "../src/data/load.js";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
test("year index restricts static paths and duplicate years", () => {
  const manifest = read("public/data/years.json");
  assert.deepEqual(
    validateYears(manifest).years.map((y) => y.id),
    ["2026", "2024"],
  );
  for (const patch of [
    { id: "2024", label: "2024", base: "https://example.com/" },
    { id: "2024", label: "2024", base: "../2024/" },
  ])
    assert.throws(() => validateYears({ ...manifest, years: [patch] }));
  assert.throws(() =>
    validateYears({
      ...manifest,
      years: [manifest.years[0], manifest.years[0]],
    }),
  );
});
test("historical names stay county-scoped and preserve leading-zero source identifiers", () => {
  assert.equal(historicalName("Lewis & Clark"), "LEWISANDCLARK");
  const rows = [
    { county: "A", precinct: "01" },
    { county: "B", precinct: "01" },
  ];
  const geometry = {
    features: ["A", "B"].map((county, i) => ({
      properties: {
        COUNTY: county,
        COUNTYFP20: `00${i + 1}`,
        NAME: "01",
        NUMBER: "000001",
      },
    })),
  };
  const joined = joinHistorical(
    rows,
    geometry,
    new Map([
      ["A", "001"],
      ["B", "002"],
    ]),
    [],
    2022,
  );
  assert.deepEqual(
    [...joined.used],
    ["2022-30001-000001", "2022-30002-000001"],
  );
  assert.throws(
    () =>
      joinHistorical(
        [
          { county: "A", precinct: "01" },
          { county: "A", precinct: "0-1" },
        ],
        structuredClone(geometry),
        new Map([
          ["A", "001"],
          ["B", "002"],
        ]),
        [],
        2022,
      ),
    /Multiple/,
  );
  const missing = joinHistorical(
    [{ county: "A", precinct: "unmatched" }],
    structuredClone(geometry),
    new Map([
      ["A", "001"],
      ["B", "002"],
    ]),
    [],
    2022,
  );
  assert.equal(missing.crosswalk[0].precinctId, null);
});
test("historical records reject duplicates, negative, missing and malformed counts, preserving real zero", () => {
  const r = {
    county: "A",
    race: "us-house-west",
    race_name: "U.S. House 1",
    type: "statewide",
    candidate: "A",
    party: "Independent",
    precinct: "01",
    votes: 0,
  };
  assert.equal(validateHistoricalRows([{ ...r }])[0].votes, 0);
  assert.throws(
    () => validateHistoricalRows([{ ...r }, { ...r }]),
    /Duplicate/,
  );
  for (const votes of [-1, null, "", NaN, "1.5"])
    assert.throws(() => validateHistoricalRows([{ ...r, votes }]));
  assert.equal(
    reconcileHistorical([{ ...r, votes: 3 }], [{ ...r, votes: 4 }])[0]
      .difference,
    -1,
  );
});
