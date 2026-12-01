import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parseFinalResults } from "./final-results-lib.mjs";
import { calculate } from "../src/election/calculations.js";
import { colorFor } from "../src/election/colors.js";
const read = (n) => JSON.parse(readFileSync(`public/data/${n}`, "utf8"));
const index = read("races.json");
const crosswalk = read("crosswalk.json");
const { rows } = parseFinalResults(
  readFileSync("sources/final-results/2026-general.csv", "utf8"),
  2026,
  read("counties.geojson"),
);
// Independent raw-label comparison against every normalized candidate record.
let checked = 0;
for (const race of index.races) {
  const data = read(race.resultsPath);
  for (const raw of rows.filter((r) => r.race === race.id)) {
    const cw = crosswalk.find(
      (c) => c.county === raw.county && c.resultPrecinct === raw.precinct,
    );
    const record = cw.precinctId
      ? data.records[cw.precinctId]
      : data.unmatched.find(
          (r) => r.county === raw.county && r.precinct === raw.precinct,
        );
    const meta = race.candidates.find(
      (c) => c.label === raw.candidate && (c.party || "") === raw.party,
    );
    assert.ok(meta);
    assert.equal(
      record.votes.find((v) => v.candidateId === meta.id)?.votes,
      Number(raw.votes),
    );
    checked++;
  }
}
const specs = [
  ["BLAINE", "BIG FLAT 1", "us-senate"],
  ["MISSOULA", null, "us-senate"],
  ["YELLOWSTONE", null, "ci-132"],
  ["GALLATIN", null, "supreme-court-4"],
  ["LINCOLN", "TOWN OF REXFORD 3", "us-senate"],
  ["FLATHEAD", "PCT 56", "us-senate"],
  ["PONDERA", "35_VALIER RURAL", "us-house-west"],
  ["PONDERA", "35_VALIER RURAL", "us-house-east"],
  ["CARBON", "P 8 RED LODGE WARD 1", "us-senate"],
];
const senate = read("results/us-senate.json");
const ranked = Object.entries(senate.records)
  .filter(([, r]) => r.totalCandidateVotes > 0)
  .sort((a, b) => a[1].totalCandidateVotes - b[1].totalCandidateVotes);
for (const [id] of [ranked[0], ranked.at(-1)]) {
  const cw = crosswalk.find((c) => c.precinctId === id);
  specs.push([cw.county, cw.resultPrecinct, "us-senate"]);
}
const checks = specs.map(([county, precinct, raceId]) => {
  precinct ??= rows
    .filter((r) => r.county === county && r.race === raceId)
    .map((r) => r.precinct)
    .sort()[0];
  const cw = crosswalk.find(
    (c) => c.county === county && c.resultPrecinct === precinct,
  );
  const race = index.races.find((r) => r.id === raceId);
  const data = read(race.resultsPath);
  const record = cw.precinctId
    ? data.records[cw.precinctId]
    : data.unmatched.find(
        (r) => r.county === county && r.precinct === precinct,
      );
  const result = calculate(record.votes);
  const status = !cw.precinctId
    ? "unmatched"
    : record.districtPartId && record.status === "split"
      ? result.status
      : record.status;
  return {
    county,
    precinct,
    precinctId: cw.precinctId,
    districtPartId: record.districtPartId || null,
    raceId,
    status,
    total: result.totalCandidateVotes,
    margin: result.margin ?? null,
    color: colorFor({ ...result, status }, race),
    candidates: result.candidates.map((c) => ({
      name: race.candidates.find((m) => m.id === c.candidateId).label,
      votes: c.votes,
      share: c.share,
      displayShare: c.share == null ? "—" : `${(c.share * 100).toFixed(1)}%`,
    })),
  };
});
writeFileSync(
  "docs/editorial-spot-checks.json",
  JSON.stringify({ checkedRawCandidateRecords: checked, checks }, null, 2) +
    "\n",
);
writeFileSync(
  "docs/editorial-spot-checks.md",
  `# Reproducible editorial checks\n\nRun \`npm run data:spot-check\`. Independently compared ${checked.toLocaleString("en-US")} recognized raw candidate records against normalized records using source labels/parties. No count differences. Source denominator includes every candidate. Full unrounded values, displayed shares and exact map colors are in [editorial-spot-checks.json](editorial-spot-checks.json).\n\n| County | Precinct | Contest | Candidate votes | State | Color |\n| --- | --- | --- | ---: | --- | --- |\n` +
    checks
      .map(
        (c) =>
          `| ${c.county} | ${c.precinct} | ${c.raceId} | ${c.total} | ${c.status} | ${c.color} |`,
      )
      .join("\n") +
    "\n\nIncludes urban/rural, very small/largest totals, independent four-way Senate, Supreme Court, ballot measure, zero votes, new Rexford geometry, split congressional eligibility and unmatched Carbon labels. County totals retain Carbon votes. No geographical reassignment or proportional scaling is applied. Automated equality checks supplement, and do not claim to replace, newsroom source review.\n",
);
console.log(
  `Spot-checked ${checked} raw records and wrote ${checks.length} editorial examples.`,
);
