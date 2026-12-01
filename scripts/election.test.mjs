import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  precinctId,
  parseCSV,
  validateRows,
  reconcile,
  validateGeometry,
} from "./election-lib.mjs";
import { calculate, voteCount } from "../src/election/calculations.js";
import { colorFor, palettes } from "../src/election/colors.js";
const read = (n) => JSON.parse(readFileSync(`public/data/${n}`, "utf8"));
test("county-qualified identifiers retain leading zeros and letters", () => {
  assert.equal(precinctId("001", "000001"), "30001-000001");
  assert.equal(precinctId("027", "00004N"), "30027-00004N");
  assert.notEqual(precinctId("001", "01"), precinctId("003", "01"));
  assert.throws(() => precinctId(1, 1));
});
test("CSV handles quoted commas, escaped quotes and multiline actual-style labels", () => {
  assert.deepEqual(parseCSV('a,b\r\n"x,y","quote ""yes""\nnext"\r\n'), [
    { a: "x,y", b: 'quote "yes"\nnext' },
  ]);
  assert.throws(() => parseCSV('a\n"oops'));
  assert.throws(() => parseCSV("a,b\nx"));
});
test("invalid counts and malformed records fail, genuine zero survives", () => {
  for (const v of [
    -1,
    null,
    undefined,
    "",
    "  ",
    "1.5",
    "-1",
    "1e3",
    NaN,
    Infinity,
  ])
    assert.throws(() => voteCount(v));
  assert.equal(voteCount("0"), 0);
  const row = {
    election: "2026-gen",
    type: "statewide",
    race: "x",
    county: "A",
    precinct: "01",
    key: "A-01",
    candidate: "C",
    party: "Independent",
    votes: "1",
  };
  assert.throws(() => validateRows([{ ...row }, { ...row }]));
  assert.throws(() => validateRows([{ ...row, county: "" }]));
});
test("three-way and independent results use every vote in denominator", () => {
  const result = calculate([
    { candidateId: "ind", votes: 125 },
    { candidateId: "dem", votes: 118 },
    { candidateId: "rep", votes: 57 },
  ]);
  assert.equal(result.totalCandidateVotes, 300);
  assert.equal(result.margin, 7 / 300);
  assert.equal(result.candidates[0].share, 125 / 300);
  const race = { candidates: [{ id: "ind", palette: "I" }] };
  assert.equal(colorFor(result, race), palettes.I[0]);
});
test("ties, missing and zero are distinct; no invented votes for missing candidates", () => {
  assert.equal(calculate(null).status, "missing");
  assert.equal(calculate([{ candidateId: "a", votes: 0 }]).status, "zero");
  assert.equal(
    calculate([
      { candidateId: "a", votes: 10 },
      { candidateId: "b", votes: 10 },
    ]).status,
    "tie",
  );
  assert.throws(() =>
    calculate([
      { candidateId: "a", votes: 0 },
      { candidateId: "a", votes: 1 },
    ]),
  );
  assert.notEqual(
    colorFor(calculate(null), {}),
    colorFor(calculate([{ candidateId: "a", votes: 0 }]), {}),
  );
});
test("exact color thresholds, ballot and nonpartisan palettes", () => {
  for (const palette of ["Y", "N", "NP1", "NP2", "L", "G"]) {
    const race = { candidates: [{ id: "a", palette }] };
    assert.equal(
      colorFor({ status: "result", leaderId: "a", margin: 0.05 }, race),
      palettes[palette][1],
    );
    assert.equal(
      colorFor({ status: "result", leaderId: "a", margin: 0.499999 }, race),
      palettes[palette][4],
    );
    assert.equal(
      colorFor({ status: "result", leaderId: "a", margin: 0.5 }, race),
      palettes[palette][5],
    );
  }
});
test("independent county reconciliation catches missing, surplus and changed votes", () => {
  const r = [{ race: "x", county: "A", candidate: "c", party: "", votes: 10 }];
  assert.equal(reconcile(r, r, "x")[0].difference, 0);
  assert.equal(reconcile(r, [{ ...r[0], votes: 11 }], "x")[0].difference, -1);
  assert.equal(reconcile([], r, "x")[0].actual, null);
  assert.equal(reconcile(r, [], "x")[0].expected, null);
});
test("real crosswalk reports Carbon ambiguity and preserves county-scoped overrides", () => {
  const v = read("validation.json");
  assert.equal(v.matchedPrecincts, 727);
  assert.deepEqual(v.unmatchedResults, [
    { county: "CARBON", precinct: "P 8 RED LODGE WARD 1", countyFips: "009" },
  ]);
  assert.equal(v.ambiguousMatches.length, 0);
  assert.equal(v.overridesUsed.length, 83);
  assert.equal(
    v.reconciliation.every(
      (r) =>
        r.discrepancies.length === 0 && r.sourceVotes === r.authoritativeVotes,
    ),
    true,
  );
  assert.equal(v.jurisdictionConflicts.length, 0);
  assert.equal(v.independentAggregateAvailable, false);
});
test("actual Blaine Senate record matches raw rows, ordering and exact metric", () => {
  const raw = parseCSV(
    readFileSync("sources/final-results/2026-general.csv", "utf8"),
  );
  const rows = raw
    .filter(
      (r) =>
        r.County === "BLAINE" &&
        r.Precinct === "BIG FLAT 1" &&
        r.Race === "UNITED STATES SENATOR",
    )
    .map((r) => ({ candidate: r["Full Name On Ballot"], votes: r.Votes }));
  const race = read("races.json").races.find((r) => r.id === "us-senate");
  const data = read(race.resultsPath);
  const result = calculate(
    Object.values(data.records).find((r) => r.sourcePrecinct === "BIG FLAT 1")
      .votes,
  );
  assert.equal(
    result.totalCandidateVotes,
    rows.reduce((s, r) => s + Number(r.votes), 0),
  );
  for (const c of result.candidates) {
    const label = race.candidates.find((m) => m.id === c.candidateId).label;
    assert.equal(
      c.votes,
      Number(rows.find((r) => r.candidate === label).votes),
    );
    assert.equal(c.share, c.votes / result.totalCandidateVotes);
  }
  assert.equal(
    result.margin,
    (result.candidates[0].votes - result.candidates[1].votes) /
      result.totalCandidateVotes,
  );
});
test("polygon validation accepts multipart and rejects open/invalid coordinates", () => {
  const g = read("precincts.geojson");
  validateGeometry(g);
  assert.ok(g.features.some((f) => f.geometry.type === "MultiPolygon"));
  const copy = structuredClone(g);
  copy.features[0].geometry.coordinates = [];
  assert.throws(() => validateGeometry(copy));
});
test("data build is deterministic across all output bytes", (t) => {
  const out = mkdtempSync(join(tmpdir(), "election-data-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  execFileSync(process.execPath, [
    "scripts/build-all-election-data.mjs",
    "--out",
    join(out, "data"),
  ]);
  const compare = (dir) => {
    for (const entry of readdirSync(join("public/data", dir), {
      withFileTypes: true,
    })) {
      const file = join(dir, entry.name);
      if (entry.isDirectory()) compare(file);
      else
        assert.deepEqual(
          readFileSync(join(out, "data", file)),
          readFileSync(join("public/data", file)),
          file,
        );
    }
  };
  compare("");
});

test("original notebook attachment confirms the exact metric and its stored rounding", () => {
  const precinct = JSON.parse(
    readFileSync("tests/fixtures/2024-notebook-record.json", "utf8"),
  );
  for (const race of precinct.races) {
    const result = calculate(
      race.candidates.map((c) => ({
        candidateId: c.candidate,
        votes: c.votes,
      })),
    );
    if (result.margin != null) {
      assert.equal(Number(result.margin.toFixed(5)), race.winnerPercentMargin);
      assert.equal(result.totalCandidateVotes, race.totalVotes);
    }
  }
});
test("full precision retains the original rounded convention’s color bins for all 2026 records", () => {
  const thresholds = [0.05, 0.1, 0.2, 0.3, 0.5];
  for (const race of read("races.json").races)
    for (const r of Object.values(read(race.resultsPath).records)) {
      const result = calculate(r.votes);
      if (result.margin == null) continue;
      assert.equal(
        thresholds.filter((t) => result.margin >= t).length,
        thresholds.filter((t) => Number(result.margin.toFixed(5)) >= t).length,
        `${race.id}: ${r.sourcePrecinct}`,
      );
    }
});

test("county and statewide aggregation includes every choice and unmatched precinct votes", async () => {
  const { aggregateVotes } = await import("../src/election/calculations.js");
  const data = read("results/us-senate.json");
  const result = aggregateVotes(Object.values(data.counties));
  assert.equal(result.totalCandidateVotes, 489269);
  assert.equal(result.candidates.length, 4);
  assert.equal(
    result.totalCandidateVotes,
    Object.values(data.records).reduce(
      (sum, r) => sum + r.totalCandidateVotes,
      0,
    ) + data.unmatched.reduce((sum, r) => sum + r.totalCandidateVotes, 0),
  );
  const expected = new Map();
  for (const r of Object.values(data.counties))
    for (const c of r.votes)
      expected.set(c.candidateId, (expected.get(c.candidateId) || 0) + c.votes);
  for (const c of result.candidates)
    assert.equal(c.share, expected.get(c.candidateId) / 489269);
});
test("requested independent and Libertarian base colors anchor increasing six-bin ramps", () => {
  assert.equal(palettes.I[3], "#6e5cb6");
  assert.equal(palettes.L[3], "#d8a627");
  assert.equal(palettes.I.length, 6);
  assert.equal(palettes.L.length, 6);
});

test("publication contains only the nine requested contests, with full commission labels", () => {
  const expected = [
    "us-senate",
    "us-house-west",
    "us-house-east",
    "ci-132",
    "ci-133",
    "i-194",
    "supreme-court-4",
    "psc-1",
    "psc-5",
  ];
  assert.deepEqual(
    read("races.json").races.map((r) => r.id),
    expected,
  );
  assert.deepEqual(
    readdirSync("public/data/results").sort(),
    expected.map((id) => `${id}.json`).sort(),
  );
  for (const r of read("races.json").races.filter((r) =>
    r.id.startsWith("psc-"),
  ))
    assert.match(r.label, /^Public Service Commission /);
  assert.equal(read("validation.json").reconciliation.length, 9);
  assert.ok(read("validation.json").excludedRows > 0);
});
