import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  readdirSync,
  rmSync,
  renameSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  canonical,
  precinctId,
  candidateId,
  parseCSV,
  validateRows,
  validateGeometry,
  reconcile,
} from "./election-lib.mjs";
import { calculate } from "../src/election/calculations.js";
import { palettes } from "../src/election/colors.js";
const args = process.argv.slice(2);
const opts = {};
for (let i = 0; i < args.length; i += 2) {
  if (!["--input", "--geometry", "--out"].includes(args[i]) || !args[i + 1])
    throw new Error(
      "Usage: data:build -- [--input directory] [--geometry prepared-precincts.geojson] [--out directory]",
    );
  opts[args[i]] = args[i + 1];
}
let input = opts["--input"] || "sources/election";
if (!existsSync(join(input, "precinct-results.csv")))
  input = resolve(input, "../../../cleaned/2026/general");
if (!existsSync(join(input, "precinct-results.csv")))
  throw new Error(
    "Precinct results missing. Supply cleaned/2026/general or outputs/2026/general with its cleaned sibling. Aggregate files cannot be mapped.",
  );
const geometryPath =
  opts["--geometry"] || "sources/geometry/prepared/precincts.geojson";
const spatialAudit = JSON.parse(
  readFileSync("docs/geometry-spatial-audit.json", "utf8"),
);
if (spatialAudit.passed !== true || spatialAudit.invalid.length)
  throw new Error(
    "Geometry requires a passing independent spatial audit. Run scripts/audit-geometry.py.",
  );
for (const layer of spatialAudit.layers) {
  const path =
    layer.name === "precincts"
      ? geometryPath
      : `sources/geometry/prepared/${layer.name}.geojson`;
  if (
    createHash("sha256").update(readFileSync(path)).digest("hex") !==
    layer.preparedSha256
  )
    throw new Error(
      `Stale spatial audit for ${layer.name}; run scripts/audit-geometry.py.`,
    );
}
const rows = validateRows(
  parseCSV(readFileSync(join(input, "precinct-results.csv"), "utf8")),
);
const counties = validateRows(
  parseCSV(readFileSync(join(input, "county-results.csv"), "utf8")),
  false,
);
const upstream = JSON.parse(
  readFileSync(join(input, "validation.json"), "utf8"),
);
if (upstream.year !== 2026 || upstream.election !== "general")
  throw new Error("Wrong source validation election");
const editorial = JSON.parse(
  readFileSync("sources/election/editorial.json", "utf8"),
);
const geometry = validateGeometry(
  JSON.parse(readFileSync(geometryPath, "utf8")),
);
const countyGeometry = validateGeometry(
  JSON.parse(
    readFileSync("sources/geometry/prepared/counties.geojson", "utf8"),
  ),
);
const countyLookup = new Map(
  countyGeometry.features.map((f) => [
    canonical(f.properties.NAME),
    f.properties.FIPS,
  ]),
);
const geometryById = new Map();
const aliases = new Map();
const overrides = JSON.parse(
  readFileSync("sources/geometry/crosswalk-overrides.json", "utf8"),
);
function alias(fips, name, id) {
  const key = JSON.stringify([fips, canonical(name)]);
  if (aliases.has(key) && aliases.get(key) !== id)
    throw new Error(`Ambiguous geometry alias ${key}`);
  aliases.set(key, id);
}
for (const f of geometry.features) {
  const p = f.properties;
  const id = precinctId(p.COUNTYFP20, p.NUMBER);
  if (geometryById.has(id)) throw new Error(`Duplicate geometry ${id}`);
  f.id = id;
  p.id = id;
  p.county = p.COUNTY;
  p.name = p.NAME;
  p.countyFips = p.COUNTYFP20;
  geometryById.set(id, f);
  for (const n of [p.NAME, p.SOSPRECINCT].filter(Boolean))
    alias(p.COUNTYFP20, n, id);
}
for (const o of overrides) {
  const id = precinctId(o.countyFips, o.geometryNumber);
  if (
    !geometryById.has(id) ||
    geometryById.get(id).properties.NAME !== o.geometryName
  )
    throw new Error("Stale crosswalk override");
  alias(o.countyFips, o.resultPrecinct, id);
}
const joins = new Map();
const used = new Set();
const unmatched = [];
const crosswalk = [];
for (const r of rows) {
  const key = JSON.stringify([canonical(r.county), r.precinct]);
  if (joins.has(key)) continue;
  const fips = countyLookup.get(canonical(r.county));
  if (!fips) throw new Error(`Unknown county ${r.county}`);
  const id = aliases.get(JSON.stringify([fips, canonical(r.precinct)])) || null;
  if (id && used.has(id)) throw new Error(`Two source precincts map to ${id}`);
  if (id) used.add(id);
  else
    unmatched.push({
      county: r.county,
      precinct: r.precinct,
      countyFips: fips,
    });
  joins.set(key, id);
  crosswalk.push({
    county: r.county,
    countyFips: fips,
    resultPrecinct: r.precinct,
    precinctId: id,
    method: id
      ? overrides.some(
          (o) =>
            o.countyFips === fips &&
            canonical(o.resultPrecinct) === canonical(r.precinct),
        )
        ? "explicit-override"
        : "exact-source-name"
      : "unmatched",
  });
}
const raceIds = [
  ...new Set(rows.filter((r) => r.type !== "unmapped").map((r) => r.race)),
].sort((a, b) =>
  a === editorial.defaultRace
    ? -1
    : b === editorial.defaultRace
      ? 1
      : a.localeCompare(b, "en", { numeric: true }),
);
const validation = {
  sourceRows: rows.length,
  sourcePrecincts: joins.size,
  geometryCount: geometry.features.length,
  matchedPrecincts: used.size,
  unmatchedResults: unmatched,
  geometryWithoutResults: geometry.features
    .filter((f) => !used.has(f.id))
    .map((f) => ({
      id: f.id,
      county: f.properties.county,
      name: f.properties.name,
    })),
  ambiguousMatches: [],
  overridesUsed: crosswalk.filter((c) => c.method === "explicit-override"),
  excludedUnmappedRows: rows.filter((r) => r.type === "unmapped").length,
  zeroVoteRecords: [],
  incompleteRecords: [],
  jurisdictionConflicts: [],
  splitCongressionalPrecincts: [],
  reconciliation: [],
  countyCoverage: [],
  upstream: {
    complete: upstream.precinct_coverage_complete,
    writeIns: upstream.write_ins,
    reporting: upstream.sheets[0].source_header,
  },
};
const outputFiles = new Map();
const races = [];
const westKeys = new Set(
  rows
    .filter((r) => r.race === "us-house-west")
    .map((r) => JSON.stringify([canonical(r.county), r.precinct])),
);
const splitKeys = new Set(
  rows
    .filter((r) => r.race === "us-house-east")
    .map((r) => JSON.stringify([canonical(r.county), r.precinct]))
    .filter((k) => westKeys.has(k)),
);
validation.splitCongressionalPrecincts = [...splitKeys].map((k) => ({
  source: JSON.parse(k),
  precinctId: joins.get(k),
  reason:
    "Source precinct reports in both congressional districts; polygon is not divided by voter eligibility.",
}));
for (const raceId of raceIds) {
  const rr = rows.filter((r) => r.race === raceId);
  const cr = counties.filter((r) => r.race === raceId);
  const sourceMeta = cr[0];
  if (!sourceMeta?.race_name) throw new Error(`Missing metadata ${raceId}`);
  const candidates = [
    ...new Map(
      rr.map((r) => [
        candidateId(r.candidate, r.party),
        {
          id: candidateId(r.candidate, r.party),
          label: r.candidate,
          party: r.party || null,
        },
      ]),
    ).values(),
  ].sort((a, b) => a.label.localeCompare(b.label, "en"));
  for (const c of candidates) {
    c.palette =
      editorial.partyPalettes[c.party] ||
      editorial.nonpartisanPalettes[raceId]?.[c.label] ||
      (!c.party ? editorial.choicePalettes[c.label] : null);
    if (!palettes[c.palette])
      throw new Error(
        `Missing explicit palette ${raceId}: ${c.label} (${c.party})`,
      );
  }
  const race = {
    id: raceId,
    label: editorial.displayLabels?.[raceId] || sourceMeta.race_name,
    type: rr[0].type,
    group: raceId.startsWith("us-")
      ? "Federal"
      : rr[0].type === "legislative"
        ? "Legislature"
        : rr[0].type === "judicial"
          ? "Courts"
          : rr[0].type === "ballot"
            ? "Ballot measures"
            : "Public Service Commission",
    district: /^(HD|SD)-/.test(raceId)
      ? raceId
      : raceId === "us-house-west"
        ? "Congressional 1"
        : raceId === "us-house-east"
          ? "Congressional 2"
          : raceId.startsWith("psc-")
            ? raceId
            : null,
    jurisdictionCounties: [
      ...new Set(cr.map((r) => countyLookup.get(canonical(r.county)))),
    ].sort(),
    candidates,
    status: "unofficial",
    suitable: true,
    resultsPath: `results/${raceId}.json`,
  };
  const records = {};
  const sourceUnmatched = [];
  let conflictCount = 0;
  const groups = new Map();
  for (const r of rr) {
    const k = JSON.stringify([canonical(r.county), r.precinct]);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  for (const [key, rs] of groups) {
    const id = joins.get(key);
    const votes = rs.map((r) => ({
      candidateId: candidateId(r.candidate, r.party),
      votes: r.votes,
    }));
    const calc = calculate(votes);
    if (!id) {
      sourceUnmatched.push({
        county: rs[0].county,
        precinct: rs[0].precinct,
        votes,
        totalCandidateVotes: calc.totalCandidateVotes,
      });
      continue;
    }
    const p = geometryById.get(id).properties;
    const record = {
      votes,
      totalCandidateVotes: calc.totalCandidateVotes,
      sourcePrecinct: rs[0].precinct,
      sourceKey: rs[0].key,
      status: calc.status,
    };
    const countyCandidates = new Set(
      cr
        .filter((r) => canonical(r.county) === canonical(rs[0].county))
        .map((r) => candidateId(r.candidate, r.party)),
    );
    if (
      [...countyCandidates].some((c) => !votes.some((v) => v.candidateId === c))
    ) {
      record.status = "incomplete";
      validation.incompleteRecords.push({ raceId, precinctId: id });
    }
    if (calc.status === "zero")
      validation.zeroVoteRecords.push({ raceId, precinctId: id });
    if (/^(HD|SD)-/.test(raceId)) {
      const [office, number] = raceId.split("-");
      const value = p[office === "HD" ? "HOUSE" : "SENATE"];
      if (Number(value) !== Number(number)) {
        record.status = "jurisdiction";
        conflictCount++;
        validation.jurisdictionConflicts.push({
          raceId,
          precinctId: id,
          sourceDistrict: raceId,
          geometryDistrict: value,
          sourcePrecinct: rs[0].precinct,
        });
      }
    }
    if (
      splitKeys.has(key) &&
      ["us-house-west", "us-house-east"].includes(raceId)
    )
      record.status = "split";
    records[id] = record;
  }
  if (conflictCount) {
    race.suitable = false;
    race.disabledReason = `Boundary district conflicts in ${conflictCount} precincts; awaiting review.`;
  }
  const countyRecords = {};
  for (const r of cr) {
    const id = countyLookup.get(canonical(r.county));
    if (!countyRecords[id])
      countyRecords[id] = { votes: [], sourceCounty: r.county };
    countyRecords[id].votes.push({
      candidateId: candidateId(r.candidate, r.party),
      votes: r.votes,
    });
  }
  for (const record of Object.values(countyRecords)) {
    record.votes.sort((a, b) => a.candidateId.localeCompare(b.candidateId));
    record.totalCandidateVotes = calculate(record.votes).totalCandidateVotes;
  }
  const rec = reconcile(rows, counties, raceId);
  const bad = rec.filter((r) => r.difference !== 0);
  validation.reconciliation.push({
    raceId,
    candidateCountyChecks: rec.length,
    discrepancies: bad,
    sourceVotes: rr.reduce((s, r) => s + r.votes, 0),
    authoritativeVotes: cr.reduce((s, r) => s + r.votes, 0),
    mappedVotes: Object.values(records).reduce(
      (s, r) => s + r.totalCandidateVotes,
      0,
    ),
    unmatchedVotes: sourceUnmatched.reduce(
      (s, r) => s + r.totalCandidateVotes,
      0,
    ),
  });
  if (bad.length)
    throw new Error(
      `County totals do not reconcile for ${raceId}: ${JSON.stringify(bad.slice(0, 3))}`,
    );
  for (const v of Object.values(records))
    v.votes.sort((a, b) => a.candidateId.localeCompare(b.candidateId));
  if (editorial.publishedRaceIds.includes(raceId)) {
    outputFiles.set(race.resultsPath, {
      raceId,
      records: Object.fromEntries(Object.entries(records).sort()),
      counties: countyRecords,
      unmatched: sourceUnmatched,
    });
    races.push(race);
  }
}
for (const [county, fips] of countyLookup) {
  const cw = crosswalk.filter((r) => r.countyFips === fips);
  validation.countyCoverage.push({
    county,
    countyFips: fips,
    total: cw.length,
    matched: cw.filter((r) => r.precinctId).length,
  });
}
for (const f of geometry.features) {
  const cw = crosswalk.find((c) => c.precinctId === f.id);
  f.properties.resultPrecinct = cw?.resultPrecinct ?? null;
}
for (const id of editorial.publishedRaceIds)
  if (!races.some((r) => r.id === id))
    throw new Error(`Configured contest missing from source: ${id}`);
races.sort(
  (a, b) =>
    editorial.publishedRaceIds.indexOf(a.id) -
    editorial.publishedRaceIds.indexOf(b.id),
);
validation.publishedContests = races.map((r) => r.id);
validation.excludedContests = raceIds.filter(
  (id) => !editorial.publishedRaceIds.includes(id),
);
const out = opts["--out"] || "public/data";
const temp = `${out}.staging`;
rmSync(temp, { recursive: true, force: true });
mkdirSync(join(temp, "results"), { recursive: true });
const write = (path, obj) =>
  writeFileSync(join(temp, path), JSON.stringify(obj) + "\n");
write("precincts.geojson", geometry);
write("counties.geojson", countyGeometry);
for (const n of ["state", "districts", "reservations", "psc"])
  write(
    `${n}.geojson`,
    JSON.parse(readFileSync(`sources/geometry/prepared/${n}.geojson`, "utf8")),
  );
for (const [name, data] of outputFiles) write(name, data);
write("races.json", {
  schemaVersion: 1,
  defaultRace: editorial.defaultRace,
  races,
});
write("validation.json", validation);
write(
  "crosswalk.json",
  crosswalk.sort(
    (a, b) =>
      a.county.localeCompare(b.county, "en") ||
      a.resultPrecinct.localeCompare(b.resultPrecinct, "en"),
  ),
);
const hashes = {};
for (const name of [
  "precinct-results.csv",
  "county-results.csv",
  "validation.json",
])
  hashes[name] = createHash("sha256")
    .update(readFileSync(join(input, name)))
    .digest("hex");
let source = JSON.parse(readFileSync("sources/election/source.json", "utf8"));
if (resolve(input) !== resolve("sources/election")) {
  const root = resolve(input, "../../..");
  source = {
    repository: "https://github.com/mtfreepress/sos-election-data-interface",
    commit: execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim(),
    files: [
      "cleaned/2026/general/precinct-results.csv",
      "cleaned/2026/general/county-results.csv",
      "cleaned/2026/general/validation.json",
    ],
  };
}
write("provenance.json", {
  election: "2026 Montana general election",
  electionDate: "2026-11-03",
  status: "unofficial",
  reporting: {
    reported: upstream.sheets[0].precincts_reporting,
    total: upstream.sheets[0].precincts_total,
    header: upstream.sheets[0].source_header,
  },
  source,
  sourceHashes: hashes,
  processedAt: upstream.processed_at,
  scriptVersion: 1,
  scriptSha256: createHash("sha256")
    .update(readFileSync(new URL(import.meta.url)))
    .digest("hex"),
  geometry: {
    ...JSON.parse(
      readFileSync("sources/geometry/prepared/report.json", "utf8"),
    ),
    sha256: createHash("sha256")
      .update(readFileSync(geometryPath))
      .digest("hex"),
  },
  caveats: editorial.caveats,
  writeIns: upstream.write_ins,
});
if (
  !races.length ||
  !races.find((r) => r.id === editorial.defaultRace && r.suitable)
)
  throw new Error("No valid default race");
// Publish locally only after all validation succeeds. Avoid half-written data builds.
const previous = `${out}.previous`;
rmSync(previous, { recursive: true, force: true });
if (existsSync(out)) renameSync(out, previous);
renameSync(temp, out);
rmSync(previous, { recursive: true, force: true });
console.log(
  `${races.length} contests; ${races.filter((r) => r.suitable).length} enabled; ${used.size}/${joins.size} precincts matched; ${unmatched.length} unmatched. All ${validation.reconciliation.reduce((s, r) => s + r.candidateCountyChecks, 0)} candidate/county totals reconcile. See ${out}/validation.json.`,
);
