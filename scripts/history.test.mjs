import test from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  historicalName,
  validateHistoricalRows,
  joinHistorical,
  reconcileHistorical,
} from "./history-lib.mjs";
import { candidateId } from "./election-lib.mjs";
import { calculate, aggregateVotes } from "../src/election/calculations.js";
import { validateYears } from "../src/data/load.js";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const snapshot = (year) =>
  JSON.parse(
    gunzipSync(readFileSync(`sources/history/${year}/workbooks.json.gz`)),
  );
test("year index restricts static paths and duplicate years", () => {
  const manifest = read("public/data/years.json");
  assert.equal(validateYears(manifest).years.length, 3);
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
for (const year of [2022, 2024])
  test(`${year} every published candidate count and county total equals the archived workbook snapshot`, () => {
    const source = snapshot(year),
      root = `public/data/history/${year}`,
      index = read(`${root}/races.json`),
      crosswalk = read(`${root}/crosswalk.json`);
    const cross = new Map(
      crosswalk.map((c) => [
        JSON.stringify([c.county, c.resultPrecinct]),
        c.precinctId,
      ]),
    );
    const files = new Map(
      index.races.map((r) => [r.id, read(`${root}/${r.resultsPath}`)]),
    );
    const checks = reconcileHistorical(source.rows, source.totals);
    assert.ok(checks.every((c) => c.difference === 0));
    assert.equal(checks.length, year === 2022 ? 690 : 976);
    for (const row of source.rows) {
      const id = cross.get(JSON.stringify([row.county, row.precinct]));
      assert.ok(id);
      const record = files.get(row.race).records[id];
      assert.equal(
        record.votes.find(
          (v) => v.candidateId === candidateId(row.candidate, row.party),
        )?.votes,
        row.votes,
      );
    }
    for (const race of index.races) {
      const data = files.get(race.id);
      const expected = source.totals
        .filter((r) => r.race === race.id)
        .reduce((s, r) => s + r.votes, 0);
      assert.equal(
        aggregateVotes(Object.values(data.counties)).totalCandidateVotes,
        expected,
      );
      for (const record of Object.values(data.records))
        assert.equal(
          calculate(record.votes).totalCandidateVotes,
          record.totalCandidateVotes,
        );
    }
    assert.ok(index.races.some((r) => r.id.startsWith("psc-")));
    assert.ok(index.races.some((r) => r.type === "ballot"));
    assert.ok(
      index.races.some((r) =>
        r.candidates.some((c) => c.party === "Independent"),
      ),
    );
    assert.ok(
      index.races
        .filter((r) => r.type === "judicial")
        .every((r) =>
          r.candidates.every((c) => ["NP1", "NP2"].includes(c.palette)),
        ),
    );
    assert.equal(
      index.races.some((r) => r.id === "us-senate"),
      year === 2024,
    );
    const v = read(`${root}/validation.json`);
    assert.equal(v.unmatchedResults.length, 0);
    assert.ok(v.statewideReconciliation.every((c) => c.difference === 0));
    const audit = read(`sources/history/${year}/geometry-audit.json`);
    assert.equal(
      audit.preparedSha256,
      createHash("sha256")
        .update(readFileSync(`sources/history/${year}/precincts.geojson`))
        .digest("hex"),
    );
    assert.ok(audit.passed);
  });
test("historical outputs are deterministic on repeated offline builds", () => {
  const temp = mkdtempSync(join(tmpdir(), "mtfp-history-test-"));
  try {
    copyFileSync(
      "public/data/counties.geojson",
      join(temp, "counties.geojson"),
    );
    const build = () =>
      execFileSync(
        process.execPath,
        ["scripts/build-historical-data.mjs", temp],
        { stdio: "pipe" },
      );
    const hashes = (dir, prefix = "") =>
      Object.fromEntries(
        readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
          f.isDirectory()
            ? Object.entries(hashes(join(dir, f.name), `${prefix}${f.name}/`))
            : [
                [
                  `${prefix}${f.name}`,
                  createHash("sha256")
                    .update(readFileSync(join(dir, f.name)))
                    .digest("hex"),
                ],
              ],
        ),
      );
    build();
    const first = hashes(temp);
    build();
    assert.deepEqual(hashes(temp), first);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
