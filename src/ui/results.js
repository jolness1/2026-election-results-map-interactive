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
  const wilderness =
    feature?.properties.countyFips === "029" &&
    feature.properties.NUMBER === "000056";
  if (!record)
    return {
      status:
        feature?.properties.resultPrecinct === null ? "unmatched" : "missing",
      candidates: [],
      wilderness,
    };
  const result = calculate(record.votes);
  return {
    ...result,
    wilderness,
    districtPartId: record.districtPartId,
    status:
      ["incomplete", "jurisdiction"].includes(record.status) ||
      (record.status === "split" && !record.districtPartId)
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
    countyLabel,
    precinctLabel,
    wilderness = false,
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
  if (result.districtPartId) {
    const note = document.createElement("p");
    note.className = "district-part-note";
    note.textContent = `Congressional District ${race.congressionalDistrict} portion only.`;
    container.append(note);
  }
  if (compact) {
    h.replaceChildren();
    for (const line of [countyLabel || title, precinctLabel].filter(Boolean)) {
      const element = document.createElement("span");
      element.textContent = line;
      h.append(element);
    }
  }
  if (
    (wilderness || result.wilderness) &&
    ["zero", "missing"].includes(result.status)
  ) {
    label.remove();
    const note = document.createElement("p");
    note.className = compact ? "tooltip-wilderness" : "result-summary";
    note.textContent =
      "This precinct contains the Bob Marshall Wilderness and doesn't conduct elections.";
    container.append(note);
    return;
  }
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
    // The notebook-style tooltip uses compact sections, not a second result table.
    const shortMessages = {
      missing: "No reported results for this contest.",
      unmatched: "Boundary match awaiting review.",
      zero: "Zero candidate votes reported.",
      incomplete: "Incomplete candidate records.",
      split:
        "Split congressional precinct; counts cover only the selected district.",
      jurisdiction: "District boundary awaiting review.",
    };
    summary.replaceChildren();
    if (result.status === "result") {
      const winnerLine = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = leader.label;
      name.style.color = palettes[leader.palette].at(-1);
      winnerLine.append(name, document.createTextNode(" leads by"));
      const marginLine = document.createElement("span");
      const margin = document.createElement("strong");
      margin.textContent = number(result.marginVotes);
      const share = document.createElement("strong");
      share.textContent = `${Math.round(result.margin * 100)} percentage-point`;
      marginLine.append(
        margin,
        document.createTextNode(" votes (a "),
        share,
        document.createTextNode(" margin)"),
      );
      summary.append(winnerLine, marginLine);
    } else
      summary.textContent =
        result.status === "tie"
          ? "Tied for the lead."
          : shortMessages[result.status] || shortMessages.missing;
    container.append(summary);
    if (result.totalCandidateVotes != null) {
      const breakdown = document.createElement("div");
      breakdown.className = "tooltip-breakdown";
      const total = document.createElement("p");
      const count = document.createElement("strong");
      count.textContent = number(result.totalCandidateVotes);
      total.append(count, document.createTextNode(" candidate votes"));
      breakdown.append(total);
      const partyLabels = {
        Republican: "R",
        Democrat: "D",
        Independent: "I",
        Libertarian: "L",
        Green: "G",
        "Non-Partisan": "nonpartisan",
      };
      for (const c of result.candidates) {
        const meta = race.candidates.find((m) => m.id === c.candidateId);
        const row = document.createElement("p");
        row.className = "tooltip-candidate";
        row.style.color = palettes[meta.palette].at(-1);
        const votes = document.createElement("strong");
        votes.textContent = `${number(c.votes)} (${c.share == null ? "—" : `${Math.round(c.share * 100)}%`})`;
        row.append(
          votes,
          document.createTextNode(
            ` – ${meta.label}${meta.party ? ` (${partyLabels[meta.party] || meta.party})` : ""}`,
          ),
        );
        breakdown.append(row);
      }
      container.append(breakdown);
    }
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
    total.textContent = `${number(result.totalCandidateVotes)} candidate votes`;
    container.append(total);
  }
}
