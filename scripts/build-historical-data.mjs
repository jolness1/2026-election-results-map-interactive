import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  renameSync,
} from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import {
  canonical,
  candidateId,
  parseCSV,
  validateGeometry,
} from "./election-lib.mjs";
import {
  validateHistoricalRows,
  joinHistorical,
  reconcileHistorical,
  historicalRecord,
} from "./history-lib.mjs";
import { palettes } from "../src/election/colors.js";
const out = process.argv[2] || "public/data";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const sha = (data) => createHash("sha256").update(data).digest("hex");
const countyGeometry = read(`${out}/counties.geojson`);
const countyLookup = new Map(
  countyGeometry.features.map((f) => [
    canonical(f.properties.NAME),
    f.properties.FIPS,
  ]),
);
const partisan = {
  Republican: "R",
  Democrat: "D",
  Libertarian: "L",
  Independent: "I",
  Green: "G",
};
const judicial = {
  "JIM RICE": "NP1",
  "BILL DALTON": "NP2",
  "INGRID GUSTAFSON": "NP1",
  "JAMES BROWN": "NP2",
  "JEREMIAH LYNCH": "NP1",
  "CORY SWANSON": "NP2",
  "KATHERINE BIDEGARAY": "NP1",
  "DAN WILSON": "NP2",
};
const definitions = [];
for (const year of [2024, 2022]) {
  const sourceRoot = `sources/history/${year}`;
  const snapshot = JSON.parse(
    gunzipSync(readFileSync(`${sourceRoot}/workbooks.json.gz`)),
  );
  if (snapshot.year !== year || snapshot.status !== "unofficial")
    throw new Error("Wrong historical election/status");
  const rows = validateHistoricalRows(snapshot.rows),
    totals = validateHistoricalRows(snapshot.totals, false);
  const geometryBytes = readFileSync(`${sourceRoot}/precincts.geojson`);
  const audit = read(`${sourceRoot}/geometry-audit.json`);
  if (
    !audit.passed ||
    audit.invalid.length ||
    audit.preparedSha256 !== sha(geometryBytes)
  )
    throw new Error("Historical spatial audit is missing or stale");
  const geometry = validateGeometry(JSON.parse(geometryBytes));
  const overrides = read(`${sourceRoot}/crosswalk-overrides.json`);
  const { joins, crosswalk, features, used } = joinHistorical(
    rows,
    geometry,
    countyLookup,
    overrides,
    year,
  );
  const checks = reconcileHistorical(rows, totals);
  if (checks.some((c) => c.difference !== 0))
    throw new Error(`Historical county reconciliation failed: ${year}`);
  const races = [],
    outputs = new Map();
  const order = (id) =>
    id === "us-senate"
      ? 0
      : id === "us-house-west"
        ? 1
        : id === "us-house-east"
          ? 2
          : id.startsWith("ci-") || id.startsWith("lr-")
            ? 3
            : id.startsWith("supreme-")
              ? 4
              : 5;
  const raceIds = [...new Set(rows.map((r) => r.race))].sort(
    (a, b) =>
      order(a) - order(b) || a.localeCompare(b, "en", { numeric: true }),
  );
  const sourceKey = (r) => JSON.stringify([canonical(r.county), r.precinct]);
  const west = new Set(
    rows.filter((r) => r.race === "us-house-west").map(sourceKey),
  );
  const split = new Set(
    rows
      .filter((r) => r.race === "us-house-east")
      .map(sourceKey)
      .filter((k) => west.has(k)),
  );
  const validation = {
    year,
    sourceRows: rows.length,
    sourcePrecincts: joins.size,
    geometryCount: geometry.features.length,
    matchedPrecincts: used.size,
    unmatchedResults: crosswalk.filter((c) => !c.precinctId),
    geometryWithoutResults: [...features.values()]
      .filter((f) => !used.has(f.id))
      .map((f) => ({
        id: f.id,
        county: f.properties.county,
        name: f.properties.name,
      })),
    ambiguousMatches: [],
    overridesUsed: crosswalk.filter(
      (c) => c.method === "explicit-historical-override",
    ),
    reconciliation: [],
    statewideReconciliation: [],
    splitCongressionalPrecincts: [...split].map((k) => ({
      source: JSON.parse(k),
      precinctId: joins.get(k),
    })),
    jurisdictionConflicts: [],
    zeroVoteRecords: [],
    incompleteRecords: [],
  };
  for (const raceId of raceIds) {
    const rr = rows.filter((r) => r.race === raceId),
      tt = totals.filter((r) => r.race === raceId);
    const candidates = [
      ...new Map(
        rr.map((r) => [
          candidateId(r.candidate, r.party),
          {
            id: candidateId(r.candidate, r.party),
            label: r.candidate,
            party: r.party === "Non-Partisan" ? null : r.party || null,
            sourceParty: r.party,
            palette:
              partisan[r.party] ||
              (r.party === "Non-Partisan"
                ? judicial[r.candidate]
                : r.candidate.toUpperCase() === "YES"
                  ? "Y"
                  : r.candidate.toUpperCase() === "NO"
                    ? "N"
                    : null),
          },
        ]),
      ).values(),
    ].sort((a, b) => a.label.localeCompare(b.label, "en"));
    if (candidates.some((c) => !palettes[c.palette]))
      throw new Error(`Unconfigured historical candidate: ${year} ${raceId}`);
    const race = {
      id: raceId,
      year,
      label: rr[0].race_name,
      type: rr[0].type,
      group: raceId.startsWith("us-")
        ? "Federal"
        : rr[0].type === "ballot"
          ? "Ballot measures"
          : rr[0].type === "judicial"
            ? "Courts"
            : "Public Service Commission",
      district:
        raceId === "us-house-west"
          ? "Congressional 1"
          : raceId === "us-house-east"
            ? "Congressional 2"
            : raceId.startsWith("psc-")
              ? raceId
              : null,
      jurisdictionCounties: [
        ...new Set(tt.map((r) => countyLookup.get(canonical(r.county)))),
      ].sort(),
      candidates,
      status: "unofficial",
      suitable: true,
      resultsPath: `results/${raceId}.json`,
      historical: true,
    };
    const groups = new Map(),
      records = {},
      counties = {},
      unmatched = [];
    for (const r of rr) {
      const k = sourceKey(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    for (const [k, rs] of groups) {
      const id = joins.get(k),
        record = {
          ...historicalRecord(rs),
          sourcePrecinct: rs[0].precinct,
          sourceKey: `${rs[0].county}-${rs[0].precinct}`,
        };
      if (!id) {
        unmatched.push({
          county: rs[0].county,
          precinct: rs[0].precinct,
          ...record,
        });
        continue;
      }
      const expected = tt
        .filter((t) => canonical(t.county) === canonical(rs[0].county))
        .map((t) => candidateId(t.candidate, t.party));
      if (
        expected.some((c) => !record.votes.some((v) => v.candidateId === c))
      ) {
        record.status = "incomplete";
        validation.incompleteRecords.push({ raceId, precinctId: id });
      }
      if (split.has(k) && raceId.startsWith("us-house-"))
        record.status = "split";
      if (record.status === "zero")
        validation.zeroVoteRecords.push({ raceId, precinctId: id });
      records[id] = record;
    }
    for (const county of race.jurisdictionCounties)
      counties[county] = {
        ...historicalRecord(
          tt.filter((r) => countyLookup.get(canonical(r.county)) === county),
        ),
        sourceCounty: countyGeometry.features.find(
          (f) => f.properties.FIPS === county,
        ).properties.NAME,
      };
    validation.reconciliation.push({
      raceId,
      candidateCountyChecks: checks.filter((c) => c.raceId === raceId).length,
      discrepancies: [],
      sourceVotes: rr.reduce((s, r) => s + r.votes, 0),
      authoritativeVotes: tt.reduce((s, r) => s + r.votes, 0),
      mappedVotes: Object.values(records).reduce(
        (s, r) => s + r.totalCandidateVotes,
        0,
      ),
      unmatchedVotes: unmatched.reduce((s, r) => s + r.totalCandidateVotes, 0),
    });
    outputs.set(race.resultsPath, {
      raceId,
      year,
      records: Object.fromEntries(Object.entries(records).sort()),
      counties,
      unmatched,
    });
    races.push(race);
  }
  if (snapshot.statewideCSV) {
    const aggregate = parseCSV(snapshot.statewideCSV);
    // Explicit source labels include a misspelling, retained in validation evidence.
    const labels = {
      "us-senate": "U.S. Senate",
      "us-house-west": "U.S. House 1",
      "us-house-east": "U.S. House 2",
      "psc-2": "PSC 2",
      "psc-3": "PSC 3",
      "psc-4": "PSC 4",
      "supreme-court-chief": "Supeme Court Chief Justice",
      "supreme-court-3": "Supreme Court Justice",
    };
    for (const race of races)
      for (const c of race.candidates) {
        const expected = aggregate.find(
          (r) =>
            r.race === labels[race.id] &&
            r.candidate === c.label &&
            r.party === c.sourceParty,
        );
        if (!expected) {
          if (labels[race.id])
            throw new Error(
              `Missing statewide historical candidate ${race.id} ${c.label}`,
            );
          continue;
        }
        const actual = totals
          .filter(
            (r) =>
              r.race === race.id && candidateId(r.candidate, r.party) === c.id,
          )
          .reduce((s, r) => s + r.votes, 0);
        const diff = actual - Number(expected.votes);
        validation.statewideReconciliation.push({
          raceId: race.id,
          candidate: c.label,
          sourceLabel: expected.race,
          sourceVotes: actual,
          authoritativeVotes: Number(expected.votes),
          difference: diff,
        });
        if (diff !== 0)
          throw new Error(
            `Historical statewide reconciliation failed: ${race.id}`,
          );
      }
  }
  const root = `${out}/history/${year}`,
    stage = `${root}.staging`;
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(`${stage}/results`, { recursive: true });
  const write = (name, data) =>
    writeFileSync(`${stage}/${name}`, JSON.stringify(data) + "\n");
  const defaultRace = races.some((r) => r.id === "us-senate")
    ? "us-senate"
    : "us-house-west";
  write("races.json", { schemaVersion: 1, year, defaultRace, races });
  write("precincts.geojson", geometry);
  write("crosswalk.json", crosswalk);
  write("validation.json", validation);
  for (const [name, data] of outputs) write(name, data);
  const caveats = [
    `${year} archived unofficial results; write-ins excluded. Precinct boundaries and contest seats vary by year. Compare county totals for consistent geographic units.`,
    "Historical district outlines are omitted: current commission boundaries must not be applied to earlier elections.",
    ...(year === 2022
      ? [
          "No U.S. Senate election in 2022. The earlier cleaned CSV incorrectly says 2023-gen; the archived workbooks explicitly identify the 2022 general election.",
          "Statewide reconciliation is limited to independent county workbook TOTALS; a standalone statewide results export is absent from this repository snapshot.",
        ]
      : [
          "Ballot-measure totals are checked against county workbook TOTALS; the aggregate statewide CSV does not include ballot measures.",
        ]),
    ...(split.size
      ? [
          "Some precincts report in both congressional districts; no district-specific lead color is assigned to those undivided polygons.",
        ]
      : []),
  ];
  write("provenance.json", {
    election: `${year} Montana general election`,
    electionDate: year === 2022 ? "2022-11-08" : "2024-11-05",
    status: "unofficial",
    source: snapshot.source,
    sourceSnapshotSha256: sha(readFileSync(`${sourceRoot}/workbooks.json.gz`)),
    sourceHeaders: [...new Set(snapshot.sheets.map((s) => s.header))],
    sourceDownloads: [...new Set(snapshot.sheets.map((s) => s.downloadedAt))],
    geometry: { ...read(`${sourceRoot}/geometry-source.json`), audit },
    caveats,
    writeIns: "excluded",
    scriptSha256: sha(readFileSync(new URL(import.meta.url))),
  });
  rmSync(root, { recursive: true, force: true });
  renameSync(stage, root);
  definitions.push({
    id: String(year),
    label: String(year),
    base: `history/${year}/`,
  });
  console.log(
    `${year}: ${races.length} contests; ${used.size}/${joins.size} source precincts matched, ${validation.unmatchedResults.length} unmatched; ${checks.length} exact county/candidate checks; ${validation.statewideReconciliation.length} exact statewide/candidate checks.`,
  );
}
writeFileSync(
  `${out}/years.json`,
  JSON.stringify({
    schemaVersion: 1,
    defaultYear: "2026",
    years: [{ id: "2026", label: "2026", base: "" }, ...definitions],
  }) + "\n",
);
