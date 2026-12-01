import { readFileSync, readdirSync } from "node:fs";
import { calculate } from "../src/election/calculations.js";
import { colorFor } from "../src/election/colors.js";
import { validateGeometry } from "./election-lib.mjs";
import {
  validateProvenance,
  validateResults,
  validateDistrictParts,
} from "../src/data/load.js";
const root = process.argv[2] || "public/data";
const read = (n) => JSON.parse(readFileSync(`${root}/${n}`, "utf8"));
const geometry = validateGeometry(read("precincts.geojson"));
const ids = new Set(geometry.features.map((f) => f.id));
if (ids.size !== geometry.features.length)
  throw new Error("Duplicate geometry");
const index = read("races.json");
if (index.schemaVersion !== 1 || !index.races.length)
  throw new Error("Invalid race index");
const totals = [];
for (const race of index.races) {
  if (!race.id || !race.label || !race.candidates.length)
    throw new Error("Missing race metadata");
  const data = validateResults(read(race.resultsPath), race, ids);
  if (race.congressionalPartsPath)
    validateDistrictParts(read(race.congressionalPartsPath), race, data, ids);
  if (data.raceId !== race.id) throw new Error("Wrong results file");
  const candidateIds = new Set(race.candidates.map((c) => c.id));
  if (candidateIds.size !== race.candidates.length)
    throw new Error("Duplicate metadata candidate");
  for (const [id, r] of Object.entries(data.records)) {
    if (!ids.has(id)) throw new Error("Unknown precinct");
    const calc = calculate(r.votes);
    if (
      calc.totalCandidateVotes !== r.totalCandidateVotes ||
      calc.candidates.some(
        (c) =>
          !candidateIds.has(c.candidateId) ||
          (c.share != null && (c.share < 0 || c.share > 1)),
      )
    )
      throw new Error("Impossible result");
    colorFor({ ...calc, status: r.status }, race);
  }
  totals.push({ raceId: race.id, precincts: Object.keys(data.records).length });
}
const v = read("validation.json");
if (
  v.reconciliation.some(
    (r) =>
      r.discrepancies.length ||
      r.sourceVotes !== r.authoritativeVotes ||
      r.mappedVotes + r.unmatchedVotes !== r.sourceVotes,
  )
)
  throw new Error("Reconciliation failed");
const expected = new Set(
  index.races.map((r) => r.resultsPath.split("/").pop()),
);
const actual = readdirSync(`${root}/results`);
if (actual.length !== expected.size || actual.some((n) => !expected.has(n)))
  throw new Error("Unexpected/missing result files");
validateProvenance(read("provenance.json"), 2026);
for (const n of ["counties", "districts", "reservations", "psc"])
  validateGeometry(read(`${n}.geojson`));
validateGeometry(read("state.geojson"), false);
console.log(
  `Validated ${totals.length} contest files and ${ids.size} polygons; ${v.unmatchedResults.length} unmatched source precinct(s), ${v.jurisdictionConflicts.length} district conflicts explicitly reported.`,
);
