import { canonical, candidateId, precinctId } from "./election-lib.mjs";
import { voteCount, calculate } from "../src/election/calculations.js";
export const historicalName = (value) =>
  canonical(value).replace(/[^A-Z0-9]/g, "");
export function validateHistoricalRows(rows, precinct = true) {
  const seen = new Set();
  for (const r of rows) {
    for (const key of [
      "county",
      "race",
      "race_name",
      "type",
      "candidate",
      ...(precinct ? ["precinct"] : []),
    ])
      if (typeof r[key] !== "string" || !r[key].trim())
        throw new Error(`Empty historical ${key}`);
    r.votes = voteCount(r.votes);
    const key = JSON.stringify([
      r.county,
      r.race,
      precinct ? r.precinct : "",
      candidateId(r.candidate, r.party),
    ]);
    if (seen.has(key)) throw new Error(`Duplicate historical result ${key}`);
    seen.add(key);
  }
  return rows;
}
export function joinHistorical(
  rows,
  geometry,
  countyLookup,
  overrides,
  year,
  prefix = `${year}-`,
) {
  const aliases = new Map(),
    features = new Map();
  const key = (fips, name) => JSON.stringify([fips, historicalName(name)]);
  const alias = (fips, name, id) => {
    const k = key(fips, name);
    if (aliases.has(k) && aliases.get(k) !== id)
      throw new Error(`Ambiguous historical alias ${k}`);
    aliases.set(k, id);
  };
  for (const [i, f] of geometry.features.entries()) {
    const p = f.properties,
      fips = countyLookup.get(canonical(p.COUNTY));
    if (!fips || (p.COUNTYFP20 && p.COUNTYFP20 !== fips))
      throw new Error("Historical county/FIPS mismatch");
    // Three original 2022 no-election placeholders have NA identifiers, two share a number.
    const id = `${prefix}${precinctId(fips, p.NUMBER)}${p.NAME === "NA" ? `-unreported-${i}` : ""}`;
    if (features.has(id))
      throw new Error(`Duplicate historical geometry ${id}`);
    f.id = id;
    Object.assign(p, {
      id,
      county: p.COUNTY,
      countyFips: fips,
      name: p.NAME,
      resultPrecinct: null,
    });
    features.set(id, f);
    if (p.NAME === "NA") continue;
    for (const name of [p.NAME, p.SOSPRECINC].filter(Boolean))
      alias(fips, name, id);
  }
  for (const o of overrides) {
    const id = `${prefix}${precinctId(o.countyFips, o.geometryNumber)}`;
    if (features.get(id)?.properties.NAME !== o.geometryName || !o.reason)
      throw new Error("Stale historical crosswalk override");
    alias(o.countyFips, o.resultPrecinct, id);
  }
  const crosswalk = [],
    joins = new Map(),
    used = new Set();
  for (const r of rows) {
    const sourceKey = JSON.stringify([canonical(r.county), r.precinct]);
    if (joins.has(sourceKey)) continue;
    const fips = countyLookup.get(canonical(r.county));
    if (!fips) throw new Error(`Unknown historical county ${r.county}`);
    const id = aliases.get(key(fips, r.precinct)) || null;
    if (id && used.has(id))
      throw new Error(`Multiple historical source precincts map to ${id}`);
    joins.set(sourceKey, id);
    if (id) {
      used.add(id);
      features.get(id).properties.resultPrecinct = r.precinct;
    }
    crosswalk.push({
      county: r.county,
      countyFips: fips,
      resultPrecinct: r.precinct,
      precinctId: id,
      method: !id
        ? "unmatched"
        : overrides.some(
              (o) =>
                o.countyFips === fips &&
                historicalName(o.resultPrecinct) === historicalName(r.precinct),
            )
          ? "explicit-historical-override"
          : "county-scoped-name",
    });
  }
  return { joins, crosswalk, features, used };
}
export function reconcileHistorical(rows, totals) {
  const actual = new Map();
  const key = (r) =>
    JSON.stringify([
      r.race,
      canonical(r.county),
      candidateId(r.candidate, r.party),
    ]);
  for (const r of rows) actual.set(key(r), (actual.get(key(r)) || 0) + r.votes);
  const checks = totals.map((r) => ({
    raceId: r.race,
    county: r.county,
    candidate: r.candidate,
    sourceVotes: actual.get(key(r)) ?? null,
    authoritativeVotes: r.votes,
    difference: actual.has(key(r)) ? actual.get(key(r)) - r.votes : null,
  }));
  const expected = new Set(totals.map(key));
  if ([...actual.keys()].some((k) => !expected.has(k)))
    throw new Error("Missing independent historical county total");
  return checks;
}
export function historicalRecord(rows) {
  const votes = rows
    .map((r) => ({
      candidateId: candidateId(r.candidate, r.party),
      votes: r.votes,
    }))
    .sort((a, b) => a.candidateId.localeCompare(b.candidateId));
  const calc = calculate(votes);
  return {
    votes,
    totalCandidateVotes: calc.totalCandidateVotes,
    status: calc.status,
  };
}
