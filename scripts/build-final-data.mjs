import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { canonical, candidateId, validateGeometry } from "./election-lib.mjs";
import { parseFinalResults } from "./final-results-lib.mjs";
import { joinHistorical, historicalRecord } from "./history-lib.mjs";
import { palettes } from "../src/election/colors.js";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const scriptHashes = Object.fromEntries(
  [
    "build-final-data.mjs",
    "final-results-lib.mjs",
    "history-lib.mjs",
    "election-lib.mjs",
  ].map((name) => [name, sha(readFileSync(`scripts/${name}`))]),
);
const partisan = {
  Republican: "R",
  Democrat: "D",
  Libertarian: "L",
  Independent: "I",
  Green: "G",
};
// Explicit source-name assignments preserve the notebook's nonpartisan ramps.
const judicial = {
  "JIM RICE": "NP1",
  "BILL D'ALTON": "NP2",
  "INGRID GUSTAFSON": "NP1",
  "JAMES BROWN": "NP2",
  "JEREMIAH LYNCH": "NP1",
  "CORY SWANSON": "NP2",
  "KATHERINE BIDEGARAY": "NP1",
  "DAN WILSON": "NP2",
  "AMY EDDY": "NP1",
};
const expected = {
  2022: [
    "us-house-west",
    "us-house-east",
    "ci-48",
    "lr-131",
    "supreme-court-1",
    "supreme-court-2",
    "psc-1",
    "psc-5",
  ],
  2024: [
    "us-senate",
    "us-house-west",
    "us-house-east",
    "ci-126",
    "ci-127",
    "ci-128",
    "supreme-court-3",
    "supreme-court-chief",
    "psc-2",
    "psc-3",
    "psc-4",
  ],
  2026: read("sources/election/editorial.json").publishedRaceIds,
};
export function buildFinalData({ input = "sources/final-results", out }) {
  const publication = read("sources/final-results/publication.json");
  if (
    publication.defaultYear !== 2026 ||
    JSON.stringify(publication.years) !== JSON.stringify([2026, 2024])
  )
    throw new Error("Publication must include 2026 (default) and 2024 only");
  const metadata = read(`${input}/metadata.json`);
  if (
    metadata.status !== "final-canvass" ||
    !metadata.authority ||
    !/^\d{4}-\d{2}-\d{2}$/.test(metadata.receivedDate)
  )
    throw new Error("Missing final-canvass source declaration");
  const countyGeometry = validateGeometry(
    read("sources/geometry/prepared/counties.geojson"),
  );
  const countyLookup = new Map(
    countyGeometry.features.map((f) => [
      canonical(f.properties.NAME),
      f.properties.FIPS,
    ]),
  );
  mkdirSync(out, { recursive: true });
  const write = (path, value) => {
    mkdirSync(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    writeFileSync(path, JSON.stringify(value) + "\n");
  };
  for (const name of ["counties", "state", "districts", "reservations", "psc"])
    write(
      `${out}/${name}.geojson`,
      read(`sources/geometry/prepared/${name}.geojson`),
    );
  const partsAudit = read("sources/geometry/congressional-parts-audit.json");
  if (
    !partsAudit.passed ||
    partsAudit.districtSha256 !==
      sha(gunzipSync(readFileSync(partsAudit.districtSource))) ||
    partsAudit.scriptSha256 !==
      sha(readFileSync("scripts/prepare-congressional-parts.py"))
  )
    throw new Error("Stale/failed congressional clipping audit");
  for (const year of publication.years) {
    const sourceFile = `${year}-general.csv`,
      bytes = readFileSync(`${input}/${sourceFile}`);
    const source = parseFinalResults(
        bytes.toString("utf8"),
        year,
        countyGeometry,
      ),
      rows = source.rows;
    const geometryPath =
      year === 2026
        ? "sources/geometry/prepared/precincts.geojson"
        : `sources/history/${year}/precincts.geojson`;
    const geometryBytes = readFileSync(geometryPath),
      geometry = validateGeometry(JSON.parse(geometryBytes));
    const spatialAudit = read(
      year === 2026
        ? "docs/geometry-spatial-audit.json"
        : `sources/history/${year}/geometry-audit.json`,
    );
    const geometryHash =
      year === 2026
        ? spatialAudit.layers.find((l) => l.name === "precincts")
            ?.preparedSha256
        : spatialAudit.preparedSha256;
    if (
      !spatialAudit.passed ||
      spatialAudit.invalid.length ||
      sha(geometryBytes) !== geometryHash
    )
      throw new Error(`Stale/failed ${year} geometry audit`);
    const overridesPath =
      year === 2026
        ? "sources/geometry/crosswalk-overrides.json"
        : `sources/history/${year}/crosswalk-overrides.json`;
    const overrides = read(overridesPath);
    const { joins, crosswalk, features, used } = joinHistorical(
      rows,
      geometry,
      countyLookup,
      overrides,
      year,
      year === 2026 ? "" : `${year}-`,
    );
    for (const c of crosswalk) {
      if (year === 2026 && c.method === "explicit-historical-override")
        c.method = "explicit-override";
      const row = rows.find(
        (r) => r.county === c.county && r.precinct === c.resultPrecinct,
      );
      c.sourceCountyId = row.sourceCountyId;
    }
    const sourceKey = (r) => JSON.stringify([r.county, r.precinct]);
    const west = new Set(
      rows.filter((r) => r.race === "us-house-west").map(sourceKey),
    );
    const split = new Set(
      rows
        .filter((r) => r.race === "us-house-east")
        .map(sourceKey)
        .filter((k) => west.has(k)),
    );
    const partAudit = partsAudit.years.find((a) => a.year === year);
    const partBytes = readFileSync(partAudit.output);
    if (
      partAudit.precinctSha256 !== sha(geometryBytes) ||
      partAudit.outputSha256 !== sha(partBytes)
    )
      throw new Error(`Stale ${year} clipped precinct geometry`);
    const parts = validateGeometry(JSON.parse(partBytes));
    const partById = new Map(parts.features.map((f) => [f.id, f]));
    for (const f of parts.features)
      if (
        !features.has(f.properties.parentId) ||
        f.properties.year !== year ||
        !["1", "2"].includes(f.properties.district)
      )
        throw new Error("Invalid district part join");
    const validation = {
      year,
      sourceStatus: "final-canvass",
      sourceRows: rows.length,
      inputRows: source.inputRows,
      excludedRows: source.inputRows - rows.length,
      excludedContests: source.excluded,
      sourcePrecincts: joins.size,
      geometryCount: geometry.features.length,
      matchedPrecincts: used.size,
      unmatchedResults: crosswalk
        .filter((c) => !c.precinctId)
        .map((c) => ({
          county: c.county,
          precinct: c.resultPrecinct,
          countyFips: c.countyFips,
        })),
      geometryWithoutResults: [...features.values()]
        .filter((f) => !used.has(f.id))
        .map((f) => ({
          id: f.id,
          county: f.properties.county,
          name: f.properties.name,
        })),
      ambiguousMatches: [],
      overridesUsed: crosswalk.filter((c) => c.method.startsWith("explicit-")),
      zeroVoteRecords: [],
      incompleteRecords: [],
      jurisdictionConflicts: [],
      splitCongressionalPrecincts: [...split].map((k) => ({
        source: JSON.parse(k),
        precinctId: joins.get(k),
      })),
      countyCoverage: [],
      reconciliation: [],
      reconciliationBasis:
        "Supplied final precinct CSV rows. County and statewide figures are sums of these rows, not independent final aggregate exports.",
      independentAggregateAvailable: false,
      congressionalClipping: partAudit,
    };
    const races = [],
      outputFiles = new Map();
    const ids = [...new Set(rows.map((r) => r.race))];
    if (
      ids.length !== expected[year].length ||
      ids.some((id) => !expected[year].includes(id))
    )
      throw new Error(`Unexpected ${year} contest inventory: ${ids}`);
    for (const raceId of expected[year]) {
      const rr = rows.filter((r) => r.race === raceId);
      const candidates = [
        ...new Map(
          rr.map((r) => [
            candidateId(r.candidate, r.party),
            {
              id: candidateId(r.candidate, r.party),
              label: r.candidate,
              party: r.party || null,
              palette:
                partisan[r.party] ||
                judicial[r.candidate] ||
                (["Yes", "For"].includes(r.candidate)
                  ? "Y"
                  : ["No", "Against"].includes(r.candidate)
                    ? "N"
                    : null),
              sourceLabels: [
                ...new Set(
                  rr
                    .filter(
                      (s) => s.candidate === r.candidate && s.party === r.party,
                    )
                    .map((s) => s.sourceCandidate),
                ),
              ],
            },
          ]),
        ).values(),
      ].sort((a, b) => a.label.localeCompare(b.label, "en"));
      if (candidates.some((c) => !palettes[c.palette]))
        throw new Error(`Unconfigured ${year} candidate palette: ${raceId}`);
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
        jurisdictionCounties: [...new Set(rr.map((r) => r.countyFips))].sort(),
        candidates,
        status: "final-canvass",
        suitable: true,
        resultsPath: `results/${raceId}.json`,
        historical: year !== 2026,
        ...(["us-house-west", "us-house-east"].includes(raceId)
          ? {
              congressionalDistrict: raceId === "us-house-west" ? "1" : "2",
              congressionalPartsPath: "congressional-parts.geojson",
            }
          : {}),
        voteCoverage:
          "All candidate/choice rows in supplied final CSV; no separate write-in category.",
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
      for (const [key, rs] of groups) {
        const id = joins.get(key),
          record = {
            ...historicalRecord(rs),
            sourcePrecinct: rs[0].precinct,
            sourceCountyId: rs[0].sourceCountyId,
            sourceKey: `${rs[0].county}-${rs[0].precinct}`,
            sourceRows: rs.map((r) => r.sourceRow),
          };
        const expectedCandidates = new Set(
          rr
            .filter((r) => r.county === rs[0].county)
            .map((r) => candidateId(r.candidate, r.party)),
        );
        if (
          [...expectedCandidates].some(
            (c) => !record.votes.some((v) => v.candidateId === c),
          )
        ) {
          record.status = "incomplete";
          validation.incompleteRecords.push({
            raceId,
            precinctId: id,
            source: JSON.parse(key),
          });
        }
        if (!id) {
          unmatched.push({
            county: rs[0].county,
            precinct: rs[0].precinct,
            ...record,
          });
          continue;
        }
        if (split.has(key) && raceId.startsWith("us-house-")) {
          if (record.status !== "incomplete") record.status = "split";
          const partId = `${id}-cd${race.congressionalDistrict}`;
          if (partById.get(partId)?.properties.parentId === id)
            record.districtPartId = partId;
        }
        if (record.status === "zero")
          validation.zeroVoteRecords.push({ raceId, precinctId: id });
        records[id] = record;
      }
      const candidateCountyChecks = [];
      for (const fips of race.jurisdictionCounties) {
        const cr = rr.filter((r) => r.countyFips === fips),
          sums = new Map();
        for (const r of cr) {
          const id = candidateId(r.candidate, r.party);
          sums.set(id, (sums.get(id) || 0) + r.votes);
        }
        const countyVotes = [...sums]
          .map(([candidateId, votes]) => ({ candidateId, votes }))
          .sort((a, b) => a.candidateId.localeCompare(b.candidateId));
        counties[fips] = {
          votes: countyVotes,
          totalCandidateVotes: cr.reduce((s, r) => s + r.votes, 0),
          sourceCounty: cr[0].county,
          sourceCountyId: cr[0].sourceCountyId,
          aggregation: "sum-of-final-precinct-rows",
        };
        for (const [candidate, votes] of sums) {
          const published = cr.reduce((sum, r) => {
            const id = joins.get(sourceKey(r)),
              rec = id
                ? records[id]
                : unmatched.find(
                    (u) => u.county === r.county && u.precinct === r.precinct,
                  );
            // Count each precinct once for this candidate, including unmatched votes.
            return (
              sum +
              (candidateId(r.candidate, r.party) === candidate
                ? rec.votes.find((v) => v.candidateId === candidate).votes
                : 0)
            );
          }, 0);
          candidateCountyChecks.push({
            countyFips: fips,
            candidateId: candidate,
            sourceVotes: votes,
            publishedVotes: published,
            difference: published - votes,
          });
        }
      }
      const discrepancies = candidateCountyChecks.filter(
        (c) => c.difference !== 0,
      );
      if (discrepancies.length)
        throw new Error(`Final vote conservation failed for ${year} ${raceId}`);
      const sourceVotes = rr.reduce((s, r) => s + r.votes, 0),
        mappedVotes = Object.values(records).reduce(
          (s, r) => s + r.totalCandidateVotes,
          0,
        ),
        unmatchedVotes = unmatched.reduce(
          (s, r) => s + r.totalCandidateVotes,
          0,
        );
      if (mappedVotes + unmatchedVotes !== sourceVotes)
        throw new Error("Final precinct totals lost votes");
      validation.reconciliation.push({
        raceId,
        sourceVotes,
        authoritativeVotes: sourceVotes,
        mappedVotes,
        unmatchedVotes,
        candidateCountyChecks: candidateCountyChecks.length,
        checks: candidateCountyChecks,
        discrepancies,
      });
      outputFiles.set(race.resultsPath, {
        raceId,
        year,
        records: Object.fromEntries(Object.entries(records).sort()),
        counties,
        unmatched,
      });
      races.push(race);
    }
    for (const [county, fips] of countyLookup) {
      const cw = crosswalk.filter((c) => c.countyFips === fips);
      validation.countyCoverage.push({
        county,
        countyFips: fips,
        total: cw.length,
        matched: cw.filter((c) => c.precinctId).length,
      });
    }
    validation.publishedContests = races.map((r) => r.id);
    const root = year === 2026 ? out : `${out}/history/${year}`;
    const defaultRace = year === 2026
      ? read("sources/election/editorial.json").defaultRace
      : year === 2022 ? "us-house-west" : "us-senate";
    write(`${root}/races.json`, { schemaVersion: 1, year, defaultRace, races });
    write(`${root}/precincts.geojson`, geometry);
    write(`${root}/congressional-parts.geojson`, parts);
    write(`${root}/crosswalk.json`, crosswalk);
    write(`${root}/validation.json`, validation);
    for (const [name, data] of outputFiles) write(`${root}/${name}`, data);
    write(`${root}/provenance.json`, {
      election: `${year} Montana general election`,
      year,
      electionDate: {
        2022: "2022-11-08",
        2024: "2024-11-05",
        2026: "2026-11-03",
      }[year],
      status: "final-canvass",
      source: {
        kind: "supplied-final-canvass",
        authority: metadata.authority,
        file: sourceFile,
        declarationSha256: sha(readFileSync(`${input}/metadata.json`)),
        sha256: sha(bytes),
        receivedDate: metadata.receivedDate,
        certificationDate: metadata.certificationDate,
      },
      geometry: {
        ...(year === 2026
          ? read("sources/geometry/prepared/report.json")
          : read(`sources/history/${year}/geometry-source.json`)),
        sha256: sha(geometryBytes),
        audit: spatialAudit,
        congressionalClipping: {
          districtSha256: partsAudit.districtSha256,
          authority: partsAudit.authority,
          ...partAudit,
        },
      },
      crosswalkOverridesSha256: sha(readFileSync(overridesPath)),
      scriptVersion: 2,
      scriptHashes,
      writeIns: metadata.writeIns,
      caveats: [
        metadata.writeIns,
        "County and contest-wide totals are summed from the supplied final precinct rows. No separate final county/state total export was supplied.",
        "Each year uses its own precinct boundaries. Precinct IDs do not assert continuity across elections.",
        ...(validation.unmatchedResults.length
          ? [
              "Carbon precinct 8 remains geographically unmatched because the result and boundary ward labels conflict. Its votes are included in county and contest-wide totals.",
            ]
          : []),
        ...(split.size
          ? [
              "Split precincts are clipped to the adopted congressional districts. Each colored portion uses only that district’s reported votes; statewide contests retain the full precinct.",
            ]
          : []),
        ...(year !== 2026
          ? [
              "Historical full-district outlines are omitted; congressional precinct clipping uses verified 2022–2030 boundaries, and commission boundaries are not retroactively applied.",
            ]
          : []),
      ],
    });
    console.log(
      `${year} final canvass: ${races.length} contests; ${rows.length} candidate rows; ${used.size}/${joins.size} source precincts matched; ${validation.unmatchedResults.length} unmatched. All published votes conserved.`,
    );
  }
  write(`${out}/years.json`, {
    schemaVersion: 1,
    defaultYear: String(publication.defaultYear),
    years: publication.years.map((year) => ({
      id: String(year),
      label: String(year),
      base: year === 2026 ? "" : `history/${year}/`,
    })),
  });
}
