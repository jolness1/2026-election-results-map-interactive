import test from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  mkdtempSync,
  rmSync,
  cpSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { parseCSV } from "./election-lib.mjs";
import { parseFinalResults, finalContest } from "./final-results-lib.mjs";
import { validateProvenance } from "../src/data/load.js";
import { calculate } from "../src/election/calculations.js";
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const counties = read("sources/geometry/prepared/counties.geojson");
test("each final schema, congressional area, source label and affiliation is explicit", () => {
  assert.deepEqual(
    finalContest("UNITED STATES REPRESENTATIVE", "1ST CONGRESSIONAL"),
    ["us-house-west", "U.S. House 1", "statewide"],
  );
  assert.deepEqual(
    finalContest("UNITED STATES REPRESENTATIVE - 2ND DISTRICT"),
    ["us-house-east", "U.S. House 2", "statewide"],
  );
  assert.equal(finalContest("COUNTY COMMISSIONER DISTRICT 1"), null);
  assert.throws(() => finalContest("UNITED STATES REPRESENTATIVE", "unknown"));
  assert.throws(() => finalContest("I-194 INITIATIVE NO. 195"));
  assert.throws(() => finalContest("SUPREME COURT JUSTICE UNKNOWN"));
  const csv = readFileSync("sources/final-results/2022-general.csv", "utf8"),
    data = parseFinalResults(csv, 2022, counties);
  assert.ok(
    data.rows.some((r) => r.candidate === "BILL D'ALTON" && r.party === ""),
  );
  assert.ok(
    data.rows.some(
      (r) => r.candidate === "JONATHAN LAMB" && r.party === "Libertarian",
    ),
  );
  assert.ok(
    data.rows.some(
      (r) =>
        r.candidate === "For" &&
        r.sourceCandidate === "1For" &&
        r.sourceParty === "NULL",
    ),
  );
  assert.ok(
    data.rows.some(
      (r) => r.candidate === "Against" && r.sourceCandidate === "2Against",
    ),
  );
  assert.equal(data.rows[0].sourceCountyId, "01");
  assert.throws(() => parseFinalResults(csv, 2024, counties), /schema/);
});
test("final import rejects duplicates, malformed votes/metadata and bad county joins without erasing zero", () => {
  const text = readFileSync("sources/final-results/2026-general.csv", "utf8");
  const lines = text.split(/\r?\n/),
    fixture = lines.slice(0, 2).join("\n") + "\n";
  assert.throws(
    () => parseFinalResults(fixture + lines[1] + "\n", 2026, counties),
    /Duplicate/,
  );
  assert.throws(
    () =>
      parseFinalResults(
        fixture.replace("1,BEAVERHEAD", "2,BEAVERHEAD"),
        2026,
        counties,
      ),
    /County ID/,
  );
  assert.throws(() =>
    parseFinalResults(fixture.replace(",41,", ",-1,"), 2026, counties),
  );
  assert.throws(
    () => parseFinalResults(fixture.replace(",DEM,", ",BAD,"), 2026, counties),
    /party/,
  );
  assert.equal(
    parseFinalResults(fixture.replace(",41,", ",0,"), 2026, counties).rows[0]
      .votes,
    0,
  );
});
for (const [year, count] of [
  [2022, 8029],
  [2024, 12791],
  [2026, 11948],
])
  test(`${year}: every published vote is traced directly to its final CSV row, including unmatched precincts`, () => {
    const root = year === 2026 ? "public/data" : `public/data/history/${year}`;
    const raw = parseCSV(
      readFileSync(`sources/final-results/${year}-general.csv`, "utf8"),
    );
    const index = read(`${root}/races.json`),
      seen = new Set(),
      sums = new Map();
    for (const race of index.races) {
      assert.equal(race.status, "final-canvass");
      const data = read(`${root}/${race.resultsPath}`);
      for (const rec of [...Object.values(data.records), ...data.unmatched]) {
        assert.equal(rec.sourceRows.length, rec.votes.length);
        for (const sourceRow of rec.sourceRows) {
          assert.ok(!seen.has(sourceRow), `duplicate row ${sourceRow}`);
          seen.add(sourceRow);
          const r = raw[sourceRow - 2];
          assert.ok(r);
          const label =
            year === 2022
              ? [r["First Name"], r["Last Name"]].filter(Boolean).join(" ")
              : (r["Name On Ballot"] ?? r["Full Name On Ballot"]);
          const expectedLabel =
            label === "1For" ? "For" : label === "2Against" ? "Against" : label;
          const meta = race.candidates.find((c) => c.label === expectedLabel);
          assert.ok(
            meta,
            `${year} source row ${sourceRow} candidate ${expectedLabel}`,
          );
          assert.equal(
            rec.votes.find((v) => v.candidateId === meta.id)?.votes,
            Number(r.Votes),
          );
          assert.equal(rec.sourcePrecinct, r.PrecinctName ?? r.Precinct);
          assert.equal(rec.sourceCountyId, r["County ID"]);
          const county = r.CountyName ?? r.County,
            k = JSON.stringify([
              county.toUpperCase().replaceAll("&", "AND"),
              race.id,
              meta.id,
            ]);
          sums.set(k, (sums.get(k) || 0) + Number(r.Votes));
        }
        assert.equal(
          calculate(rec.votes).totalCandidateVotes,
          rec.totalCandidateVotes,
        );
      }
      for (const [fips, rec] of Object.entries(data.counties)) {
        for (const v of rec.votes)
          assert.equal(
            v.votes,
            sums.get(
              JSON.stringify([rec.sourceCounty, race.id, v.candidateId]),
            ),
          );
      }
    }
    assert.equal(seen.size, count);
    const p = validateProvenance(read(`${root}/provenance.json`), year);
    assert.equal(
      p.source.sha256,
      createHash("sha256")
        .update(readFileSync(`sources/final-results/${year}-general.csv`))
        .digest("hex"),
    );
    assert.equal(p.source.certificationDate, null);
    const report = read(`${root}/validation.json`);
    assert.equal(report.independentAggregateAvailable, false);
    assert.equal(report.unmatchedResults.length, year === 2026 ? 1 : 0);
    assert.ok(
      report.reconciliation.every((r) =>
        r.checks.every((c) => c.difference === 0),
      ),
    );
  });
test("a failed final build leaves the previous published directory intact", (t) => {
  const temp = mkdtempSync(join(tmpdir(), "mtfp-canvass-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  cpSync("sources/final-results", join(temp, "input"), { recursive: true });
  const bad = join(temp, "input/2024-general.csv");
  writeFileSync(bad, "wrong,header\n1,2\n");
  const out = join(temp, "out");
  cpSync("public/data", out, { recursive: true });
  const prior = readFileSync(join(out, "races.json"));
  const result = spawnSync(
    process.execPath,
    [
      "scripts/build-all-election-data.mjs",
      "--input",
      join(temp, "input"),
      "--out",
      out,
    ],
    { encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /schema/);
  assert.deepEqual(readFileSync(join(out, "races.json")), prior);
});
