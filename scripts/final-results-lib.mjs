import { canonical, candidateId, parseCSV } from "./election-lib.mjs";
import { voteCount } from "../src/election/calculations.js";
export const finalSchemas = {
  2022: [
    "County ID",
    "County",
    "Precinct",
    "Race Name",
    "First Name",
    "Last Name",
    "Party",
    "Votes",
  ],
  2024: [
    "County ID",
    "CountyName",
    "PrecinctName",
    "Race Name",
    "Area",
    "Last Name",
    "Party",
    "Votes",
    "Name On Ballot",
  ],
  2026: [
    "County ID",
    "County",
    "Precinct",
    "Race",
    "District",
    "Candidate Last Name",
    "Party",
    "Votes",
    "Full Name On Ballot",
  ],
};
export function finalContest(title, area = "") {
  const t = canonical(title);
  if (t === "UNITED STATES SENATOR")
    return ["us-senate", "U.S. Senate", "statewide"];
  if (
    t === "UNITED STATES REPRESENTATIVE" ||
    t.startsWith("UNITED STATES REPRESENTATIVE - ")
  ) {
    const district =
      t === "UNITED STATES REPRESENTATIVE"
        ? canonical(area)
        : t.split(" - ")[1];
    if (["1ST CONGRESSIONAL", "1ST DISTRICT"].includes(district))
      return ["us-house-west", "U.S. House 1", "statewide"];
    if (["2ND CONGRESSIONAL", "2ND DISTRICT"].includes(district))
      return ["us-house-east", "U.S. House 2", "statewide"];
    throw new Error(`Unknown congressional district: ${area} ${title}`);
  }
  if (t === "SUPREME COURT CHIEF JUSTICE")
    return ["supreme-court-chief", "Supreme Court Chief Justice", "judicial"];
  let m = t.match(/^SUPREME COURT JUSTICE #(\d+)$/);
  if (m)
    return [
      `supreme-court-${m[1]}`,
      `Supreme Court Justice #${m[1]}`,
      "judicial",
    ];
  m = t.match(/^PUBLIC SERVICE COMMISSIONER,? DISTRICT (\d+)$/);
  if (m) return [`psc-${m[1]}`, `Public Service Commission ${m[1]}`, "psc"];
  m = t.match(
    /^CI-(\d+) (?:A CONSTITUTIONAL AMENDMENT PROPOSED BY INITIATIVE PETITION|CONSTITUTIONAL INITIATIVE NO\. \d+)$/,
  );
  if (m) return [`ci-${m[1]}`, `CI-${m[1]}`, "ballot"];
  m = t.match(/^I-(\d+) INITIATIVE NO\. (\d+)$/);
  if (m) {
    if (m[1] !== m[2]) throw new Error("Conflicting initiative numbers");
    return [`i-${m[1]}`, `I-${m[1]}`, "ballot"];
  }
  m = t.match(/^CONSTITUTIONAL AMENDMENT NO\. (\d+)$/);
  if (m) return [`ci-${m[1]}`, `Constitutional Amendment ${m[1]}`, "ballot"];
  m = t.match(/^LEGISLATIVE REFERENDUM NO\. (\d+)$/);
  if (m) return [`lr-${m[1]}`, `Legislative Referendum ${m[1]}`, "ballot"];
  if (
    /^(SUPREME COURT (?:CHIEF )?JUSTICE|PUBLIC SERVICE COMMISSIONER|UNITED STATES (SENATOR|REPRESENTATIVE)|CI-|I-)/.test(
      t,
    )
  )
    throw new Error(`Unrecognized map contest: ${title}`);
  return null;
}
const parties = {
  DEM: "Democrat",
  REP: "Republican",
  LIB: "Libertarian",
  IND: "Independent",
  GRN: "Green",
  NON: "",
  NP: "",
};
export function parseFinalResults(text, year, countyGeometry) {
  const raw = parseCSV(text.replace(/^\uFEFF/, ""));
  if (
    !raw.length ||
    JSON.stringify(Object.keys(raw[0])) !== JSON.stringify(finalSchemas[year])
  )
    throw new Error(`Unexpected ${year} final CSV schema`);
  const countyOrder = countyGeometry.features
    .map((f) => canonical(f.properties.NAME))
    .sort();
  const fips = new Map(
    countyGeometry.features.map((f) => [
      canonical(f.properties.NAME),
      f.properties.FIPS,
    ]),
  );
  const rows = [],
    excluded = new Map(),
    seen = new Set();
  for (const [i, r] of raw.entries()) {
    const votes = voteCount(r.Votes),
      county = canonical(r.CountyName ?? r.County),
      precinct = r.PrecinctName ?? r.Precinct;
    if (
      !fips.has(county) ||
      !/^\d{1,2}$/.test(r["County ID"]) ||
      Number(r["County ID"]) !== countyOrder.indexOf(county) + 1
    )
      throw new Error(`County ID/name mismatch at ${year} CSV row ${i + 2}`);
    if (!precinct?.trim())
      throw new Error(`Missing precinct at ${year} CSV row ${i + 2}`);
    const title = r["Race Name"] ?? r.Race,
      area = r.Area ?? r.District ?? "";
    if (typeof title !== "string" || !title.trim())
      throw new Error(`Missing contest at ${year} CSV row ${i + 2}`);
    const meta = finalContest(title, area);
    if (!meta) {
      excluded.set(title, (excluded.get(title) || 0) + 1);
      continue;
    }
    let candidate =
      year === 2022
        ? [r["First Name"], r["Last Name"]]
            .filter((v) => v?.trim())
            .join(" ")
            .trim()
        : (r["Name On Ballot"] ?? r["Full Name On Ballot"]).trim();
    const sourceCandidate = candidate,
      code = r.Party.trim();
    let party = parties[code];
    if (meta[2] === "ballot") {
      if (!["", "NULL"].includes(code))
        throw new Error(`Unexpected ballot affiliation ${code}`);
      party = "";
      if (year === 2022) {
        if (candidate === "1For") candidate = "For";
        else if (candidate === "2Against") candidate = "Against";
        else throw new Error(`Unknown 2022 ballot choice ${candidate}`);
      }
      if (!["Yes", "No", "For", "Against"].includes(candidate))
        throw new Error(`Unknown ballot choice ${candidate}`);
    } else if (party === undefined)
      throw new Error(`Unknown map candidate party ${code}`);
    if (!candidate)
      throw new Error(`Missing candidate at ${year} CSV row ${i + 2}`);
    const key = JSON.stringify([
      county,
      precinct,
      meta[0],
      candidateId(candidate, party),
    ]);
    if (seen.has(key))
      throw new Error(`Duplicate final candidate/precinct/contest ${key}`);
    seen.add(key);
    rows.push({
      year,
      county,
      countyFips: fips.get(county),
      sourceCountyId: r["County ID"],
      precinct,
      race: meta[0],
      race_name: meta[1],
      type: meta[2],
      candidate,
      party,
      votes,
      sourceCandidate,
      sourceParty: r.Party,
      sourceRace: title,
      sourceDistrict: area,
      sourceRow: i + 2,
    });
  }
  return {
    rows,
    inputRows: raw.length,
    excluded: [...excluded]
      .map(([race, rows]) => ({ race, rows }))
      .sort((a, b) => a.race.localeCompare(b.race)),
  };
}
