import { calculate } from "../election/calculations.js";
import { palettes } from "../election/colors.js";
const numberFormatter = new Intl.NumberFormat("en-US");
export const number = (n) => numberFormatter.format(n);
export const percent = (n) => (n == null ? "—" : `${(n * 100).toFixed(1)}%`);
export const messages = {
  missing:
    "No reported results for this contest here. This may be outside the contest’s district or have no available report.",
  unmatched:
    "Results are not mapped: the precinct labels in the results and boundary source conflict. Awaiting verification.",
  zero: "The source reports zero candidate votes in this contest. Vote shares and a leader cannot be calculated.",
  incomplete: "Candidate records are incomplete. No leader or margin is shown.",
  split:
    "This precinct reports in both congressional districts. Counts below cover only the selected district’s voters. The polygon cannot locate those voters, so no lead color is assigned.",
  jurisdiction:
    "The reported contest district conflicts with the boundary source. Awaiting verification.",
};
export function presentation(record, feature, race) {
  if (!record)
    return {
      status:
        feature?.properties.resultPrecinct === null ? "unmatched" : "missing",
      candidates: [],
    };
  const result = calculate(record.votes);
  return {
    ...result,
    status: ["incomplete", "jurisdiction", "split"].includes(record.status)
      ? record.status
      : result.status,
  };
}
export function resultContent(
  container,
  {
    title,
    race,
    result,
    county = false,
    compact = false,
    scope = county ? "County" : "Precinct",
  },
) {
  container.replaceChildren();
  const h = document.createElement("h2");
  h.textContent = title;
  container.append(h);
  const label = document.createElement("p");
  label.className = "race-name";
  label.textContent = race.label;
  label.title = race.label;
  container.append(label);
  const summary = document.createElement("p");
  summary.className = "result-summary";
  const leader = race.candidates.find((c) => c.id === result.leaderId);
  summary.textContent =
    result.status === "result"
      ? `${leader.label} leads by ${number(result.marginVotes)} votes (${(result.margin * 100).toFixed(1)} percentage points).`
      : result.status === "tie"
        ? "Tied for the lead."
        : messages[result.status] || messages.missing;
  if (compact) {
    const shortMessages = {
      missing: "No reported results for this contest.",
      unmatched: "Boundary match awaiting review.",
      zero: "Zero candidate votes reported.",
      incomplete: "Incomplete candidate records.",
      split: "Split congressional precinct; select for details.",
      jurisdiction: "District boundary awaiting review.",
    };
    summary.textContent =
      result.status === "result"
        ? `${leader.label} leads by ${(result.margin * 100).toFixed(1)} points.`
        : result.status === "tie"
          ? "Tied for the lead."
          : shortMessages[result.status] || shortMessages.missing;
    container.append(summary);
    if (result.status === "result") {
      const votes = document.createElement("p");
      votes.className = "tooltip-votes";
      const candidate = result.candidates.find(
        (c) => c.candidateId === result.leaderId,
      );
      votes.textContent = `${number(candidate.votes)} votes · ${percent(candidate.share)} share`;
      container.append(votes);
    }
    const hint = document.createElement("p");
    hint.className = "tooltip-hint";
    hint.textContent = "Click for full results";
    container.append(hint);
    return;
  }
  container.append(summary);
  if (result.totalCandidateVotes != null) {
    const table = document.createElement("table");
    const caption = document.createElement("caption");
    caption.textContent = `${scope} candidate votes`;
    table.append(caption);
    const head = document.createElement("thead");
    const tr = document.createElement("tr");
    for (const s of ["Candidate / choice", "Votes", "Share"]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = s;
      tr.append(th);
    }
    head.append(tr);
    table.append(head);
    const body = document.createElement("tbody");
    for (const c of result.candidates) {
      const meta = race.candidates.find((m) => m.id === c.candidateId);
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = meta.label;
      name.style.borderLeft = `4px solid ${palettes[meta.palette][4]}`;
      if (meta.party) {
        const party = document.createElement("span");
        party.className = "party";
        party.textContent = meta.party;
        name.append(party);
      }
      const votes = document.createElement("td");
      votes.textContent = number(c.votes);
      const share = document.createElement("td");
      share.textContent = percent(c.share);
      row.append(name, votes, share);
      body.append(row);
    }
    table.append(body);
    container.append(table);
    const total = document.createElement("p");
    total.className = "total";
    total.textContent = `${number(result.totalCandidateVotes)} candidate votes · excludes write-ins`;
    container.append(total);
  }
}
