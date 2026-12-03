import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parseFinalResults } from "./final-results-lib.mjs";
import { calculate } from "../src/election/calculations.js";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const index = read("public/data/races.json");
const crosswalk = read("public/data/crosswalk.json");
const features = new Map(read("public/data/precincts.geojson").features.map((f) => [f.id, f]));
const { rows } = parseFinalResults(
  readFileSync("sources/final-results/2026-general.csv", "utf8"),
  2026,
  read("public/data/counties.geojson"),
);
const source = new Map();
for (const row of rows) {
  const key = JSON.stringify([row.race, row.county, row.precinct, row.candidate, row.party || ""]);
  assert.ok(!source.has(key), `Duplicate source row: ${key}`);
  source.set(key, Number(row.votes));
}
const votes = [], outcomes = [], summary = [];
let checked = 0;
for (const race of index.races) {
  const data = read(`public/data/${race.resultsPath}`);
  const stats = new Map(race.candidates.map((c) => [c.id, {
    year: index.year, race_id: race.id, race: race.label, candidate: c.label,
    party: c.party || "", votes: 0, precincts_won: 0, precincts_tied_for_first: 0,
    zero_vote_precincts: 0, mapped_precincts_won: 0, unmapped_precincts_won: 0,
  }]));
  const records = [
    ...Object.entries(data.records).map(([id, record]) => {
      const cw = crosswalk.find((c) => c.precinctId === id);
      assert.ok(cw, `No crosswalk for ${id}`);
      return { id, county: cw.county, precinct: cw.resultPrecinct, record };
    }),
    ...data.unmatched.map((record) => ({ id: "", county: record.county, precinct: record.precinct, record })),
  ].sort((a, b) => a.county.localeCompare(b.county) || a.precinct.localeCompare(b.precinct));
  for (const { id, county, precinct, record } of records) {
    const result = calculate(record.votes);
    const leaders = result.totalCandidateVotes > 0
      ? result.candidates.filter((c) => c.votes === result.candidates[0].votes)
      : [];
    const common = {
      year: index.year, race_id: race.id, race: race.label, county, precinct,
      precinct_id: id, mapped: Boolean(id), district_part_id: record.districtPartId || "",
      record_status: record.status, outcome: result.status,
      total_candidate_votes: result.totalCandidateVotes,
    };
    outcomes.push({ ...common,
      winner: leaders.length === 1 ? race.candidates.find((c) => c.id === leaders[0].candidateId).label : "",
      tied_candidates: leaders.length > 1 ? leaders.map((v) => race.candidates.find((c) => c.id === v.candidateId).label).join("; ") : "",
      winning_votes: leaders[0]?.votes ?? "", margin_votes: result.marginVotes ?? "",
      margin_percentage_points: result.margin == null ? "" : result.margin * 100,
    });
    for (const candidate of race.candidates) {
      const vote = record.votes.find((v) => v.candidateId === candidate.id);
      assert.ok(vote, `Missing candidate in ${race.id}: ${county} ${precinct}`);
      const key = JSON.stringify([race.id, county, precinct, candidate.label, candidate.party || ""]);
      assert.equal(vote.votes, source.get(key), `Source mismatch: ${key}`);
      checked++;
      const won = leaders.length === 1 && leaders[0].candidateId === candidate.id;
      const tied = leaders.length > 1 && leaders.some((v) => v.candidateId === candidate.id);
      votes.push({ ...common, candidate: candidate.label, party: candidate.party || "",
        votes: vote.votes,
        vote_share_percent: result.totalCandidateVotes ? vote.votes / result.totalCandidateVotes * 100 : "",
        won, tied_for_first: tied,
      });
      const stat = stats.get(candidate.id);
      stat.votes += vote.votes;
      stat.precincts_won += Number(won);
      stat.precincts_tied_for_first += Number(tied);
      stat.zero_vote_precincts += Number(result.status === "zero");
      stat.mapped_precincts_won += Number(won && Boolean(id));
      stat.unmapped_precincts_won += Number(won && !id);
    }
    if (id) assert.ok(features.has(id));
  }
  for (const candidate of race.candidates) {
    const stat = stats.get(candidate.id);
    const countyTotal = Object.values(data.counties).reduce((sum, record) =>
      sum + (record.votes.find((v) => v.candidateId === candidate.id)?.votes ?? 0), 0);
    assert.equal(stat.votes, countyTotal, `County reconciliation: ${race.id} ${candidate.label}`);
    summary.push(stat);
  }
}
const publishedIds = new Set(index.races.map((r) => r.id));
assert.equal(checked, rows.filter((r) => publishedIds.has(r.race)).length);
function csv(path, records) {
  const columns = Object.keys(records[0]);
  const cell = (value) => `"${String(value).replaceAll('"', '""')}"`;
  writeFileSync(path, [columns, ...records.map((r) => columns.map((k) => r[k]))]
    .map((row) => row.map(cell).join(",")).join("\n") + "\n");
}
csv("docs/precinct-candidate-votes-2026.csv", votes);
csv("docs/precincts-won-by-candidate-2026.csv", votes.filter((r) => r.won).sort((a, b) =>
  a.race_id.localeCompare(b.race_id) || a.candidate.localeCompare(b.candidate) ||
  a.county.localeCompare(b.county) || a.precinct.localeCompare(b.precinct)));
csv("docs/precinct-winners-2026.csv", outcomes);
csv("docs/candidate-precinct-summary-2026.csv", summary);
const candidateCounties = index.races.map((race) => ({
  race: race.label,
  candidates: race.candidates.map((candidate) => {
    const candidateRows = votes.filter((r) => r.race_id === race.id && r.candidate === candidate.label);
    const counties = [...new Set(candidateRows.map((r) => r.county))].sort().map((County) => ({
      County,
      wonPrecincts: candidateRows.filter((r) => r.county === County && r.won)
        .map((r) => r.precinct).sort(),
    }));
    assert.equal(counties.reduce((sum, county) => sum + county.wonPrecincts.length, 0),
      summary.find((s) => s.race_id === race.id && s.candidate === candidate.label).precincts_won);
    return { candidate: candidate.label, counties };
  }),
}));
writeFileSync("docs/candidate-county-wins-2026.json", JSON.stringify(candidateCounties, null, 2) + "\n");
csv("docs/candidate-county-wins-2026.csv", candidateCounties.flatMap((race) =>
  race.candidates.flatMap((candidate) => candidate.counties.map((county) => ({
    race: race.race, candidate: candidate.candidate,
    County: county.County, wonPrecincts: county.wonPrecincts.join("; "),
  })))));
const audit = {
  year: index.year, races: index.races.length, candidateVoteRowsChecked: checked,
  precinctContestRecords: outcomes.length,
  tiedPrecinctContests: outcomes.filter((r) => r.outcome === "tie"),
  zeroVotePrecinctContests: outcomes.filter((r) => r.outcome === "zero"),
  unmappedPrecinctContests: outcomes.filter((r) => !r.mapped),
  notes: [
    "Covers all nine published 2026 contests, including ballot choices.",
    "Wins mean a unique highest vote count in the precinct; ties and all-zero totals are not wins.",
    "Unmapped source precincts are included and identified separately.",
    "Split congressional precincts use only votes in the selected district; district_part_id identifies the mapped portion.",
    "Every candidate vote row equals the supplied final canvass CSV, and candidate totals reconcile to county totals.",
    "This checks the supplied data; it is not independent verification of election returns.",
  ],
  summary,
};
writeFileSync("docs/precinct-results-audit-2026.json", JSON.stringify(audit, null, 2) + "\n");
console.log(JSON.stringify({ races: audit.races, checked, precinctContestRecords: outcomes.length,
  ties: audit.tiedPrecinctContests.length, zeroVotes: audit.zeroVotePrecinctContests.length,
  unmapped: audit.unmappedPrecinctContests.length }, null, 2));
