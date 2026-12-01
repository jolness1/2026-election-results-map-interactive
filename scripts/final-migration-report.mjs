// One-time comparison with the last published-source revision. Never a build input.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const baseline = "7317241";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const old = (path) =>
  JSON.parse(
    execFileSync("git", ["show", `${baseline}:${path}`], {
      encoding: "utf8",
      maxBuffer: 30 * 1024 * 1024,
    }),
  );
const aliases = {
  "BILL D'ALTON": "BILL DALTON",
  "JONATHAN LAMB": "JOHN LAMB",
  "RYAN ZINKE": "RYAN K ZINKE",
  "MATTHEW ROSENDALE": "MATT ROSENDALE",
  "SAMUEL RANKIN": "SAM RANKIN",
  "RANDALL PINOCCI": "RANDY PINOCCI",
  For: "YES",
  Against: "NO",
};
const report = {
  baseline,
  comparison:
    "Earlier published snapshot versus supplied final canvass. Alias table below is used only for this audit, never to change final votes or labels.",
  auditOnlyCandidateAliases: aliases,
  years: [],
};
for (const year of read("public/data/years.json").years.map((y) =>
  Number(y.id),
)) {
  const root = year === 2026 ? "public/data" : `public/data/history/${year}`,
    prior = old(`${root}/races.json`),
    next = read(`${root}/races.json`);
  const result = {
    year,
    checkedCandidatePrecinctRows: 0,
    voteDifferences: [],
    candidateLabelChanges: [],
    unmatchedComparison: [],
  };
  for (const race of next.races) {
    const before = prior.races.find((r) => r.id === race.id),
      p = old(`${root}/${before.resultsPath}`),
      n = read(`${root}/${race.resultsPath}`);
    for (const c of race.candidates) {
      const meta = before.candidates.find(
        (v) =>
          v.label === c.label ||
          (year === 2022 && v.label === aliases[c.label]),
      );
      if (!meta)
        throw new Error(
          `Unreviewed label difference: ${year} ${race.id} ${c.label}`,
        );
      if (meta.label !== c.label)
        result.candidateLabelChanges.push({
          raceId: race.id,
          previous: meta.label,
          final: c.label,
        });
      const sourceRecords = [
        ...Object.entries(n.records),
        ...n.unmatched.map((r) => [null, r]),
      ];
      for (const [id, rec] of sourceRecords) {
        const oldRec = id
          ? p.records[id]
          : p.unmatched.find(
              (r) => r.county === rec.county && r.precinct === rec.precinct,
            );
        const value = rec.votes.find((v) => v.candidateId === c.id);
        if (!value) continue;
        const previous = oldRec?.votes.find((v) => v.candidateId === meta.id);
        if (!previous) {
          result.unmatchedComparison.push({
            raceId: race.id,
            precinct: id || rec.precinct,
            candidate: c.label,
          });
          continue;
        }
        result.checkedCandidatePrecinctRows++;
        if (previous.votes !== value.votes)
          result.voteDifferences.push({
            raceId: race.id,
            precinct: id || rec.precinct,
            candidate: c.label,
            previous: previous.votes,
            final: value.votes,
          });
      }
    }
  }
  report.years.push(result);
}
writeFileSync(
  "docs/final-canvass-comparison.json",
  JSON.stringify(report, null, 2) + "\n",
);
for (const r of report.years)
  console.log(
    `${r.year}: ${r.checkedCandidatePrecinctRows} prior/final counts compared; ${r.voteDifferences.length} vote changes, ${r.candidateLabelChanges.length} label changes, ${r.unmatchedComparison.length} unmatched comparisons.`,
  );
