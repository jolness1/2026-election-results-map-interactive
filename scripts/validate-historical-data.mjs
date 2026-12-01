import { readFileSync, readdirSync } from "node:fs";
import { validatePrecincts } from "../src/data.js";
import {
  validateYears,
  validateProvenance,
  validateIndex,
  validateResults,
  validateDistrictParts,
} from "../src/data/load.js";
import { calculate, aggregateVotes } from "../src/election/calculations.js";
const root = process.argv[2] || "public/data";
const read = (path) => JSON.parse(readFileSync(`${root}/${path}`, "utf8"));
for (const year of validateYears(read("years.json")).years.filter(
  (y) => y.base,
)) {
  const base = year.base,
    index = validateIndex(read(`${base}races.json`));
  if (String(index.year) !== year.id) throw new Error("Wrong historical year");
  const geometry = validatePrecincts(read(`${base}precincts.geojson`));
  const ids = new Set(geometry.features.map((f) => f.id));
  const files = new Set(
    index.races.map((r) => r.resultsPath.split("/").at(-1)),
  );
  const actual = readdirSync(`${root}/${base}results`);
  if (actual.length !== files.size || actual.some((f) => !files.has(f)))
    throw new Error("Unexpected historical result files");
  for (const race of index.races) {
    const data = validateResults(read(`${base}${race.resultsPath}`), race, ids);
    if (race.congressionalPartsPath)
      validateDistrictParts(
        read(`${base}${race.congressionalPartsPath}`),
        race,
        data,
        ids,
      );
    if (data.year !== index.year)
      throw new Error("Wrong historical result year");
    const mapped = aggregateVotes(
      Object.values(data.records),
    ).totalCandidateVotes;
    const unmatched = data.unmatched.reduce(
      (s, r) => s + calculate(r.votes).totalCandidateVotes,
      0,
    );
    const county = aggregateVotes(
      Object.values(data.counties),
    ).totalCandidateVotes;
    if (mapped + unmatched !== county)
      throw new Error("Historical published votes do not reconcile");
  }
  const v = read(`${base}validation.json`),
    p = read(`${base}provenance.json`);
  if (
    v.reconciliation.some(
      (r) =>
        r.discrepancies.length ||
        r.sourceVotes !== r.authoritativeVotes ||
        r.mappedVotes + r.unmatchedVotes !== r.sourceVotes,
    )
  )
    throw new Error("Historical reconciliation failed");
  validateProvenance(p, year.id);
  if (!p.geometry.audit.passed || p.status !== "final-canvass")
    throw new Error("Invalid historical provenance");
  console.log(
    `Validated ${year.id}: ${index.races.length} contests, ${ids.size} features, ${v.unmatchedResults.length} unmatched source precincts.`,
  );
}
