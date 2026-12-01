import {
  palettes,
  binLabels,
  states,
  reservationStyle,
} from "../election/colors.js";
import { calculate } from "../election/calculations.js";
import { percent } from "./results.js";
export function renderLegend(container, race, data) {
  container.replaceChildren();
  const heading = document.createElement("h2");
  heading.textContent = "Lead over the next candidate, in percentage points";
  container.append(heading);
  const aggregate = new Map();
  for (const r of Object.values(data.counties))
    for (const v of r.votes)
      aggregate.set(
        v.candidateId,
        (aggregate.get(v.candidateId) || 0) + v.votes,
      );
  const total = calculate(
    [...aggregate].map(([candidateId, votes]) => ({ candidateId, votes })),
  );
  const grid = document.createElement("div");
  grid.className = "legend-grid";
  const first = document.createElement("span");
  first.className = "legend-column-label";
  first.textContent = "Candidate · overall share";
  grid.append(first);
  const bins = document.createElement("div");
  bins.className = "legend-bins";
  for (const label of binLabels) {
    const cell = document.createElement("span");
    cell.textContent = ["<5", "5+", "10+", "20+", "30+", "50+"][
      binLabels.indexOf(label)
    ];
    cell.title = `${label} percentage points`;
    bins.append(cell);
  }
  grid.append(bins);
  // Every candidate shares the same denominator, so vote totals give exact
  // share ordering without display rounding. Break ties alphabetically.
  const candidates = [...race.candidates].sort(
    (a, b) =>
      (aggregate.get(b.id) || 0) - (aggregate.get(a.id) || 0) ||
      a.label.localeCompare(b.label, "en"),
  );
  for (const candidate of candidates) {
    const label = document.createElement("span");
    label.className = "candidate-key";
    label.textContent = `${candidate.label}${candidate.party ? ` (${{ Republican: "R", Democrat: "D", Independent: "I", Libertarian: "L", Green: "G", "Non-Partisan": "nonpartisan" }[candidate.party] || candidate.party})` : ""} · ${percent(total.candidates.find((c) => c.candidateId === candidate.id)?.share)}${total.leaderId === candidate.id ? " *" : ""}`;
    grid.append(label);
    const ramp = document.createElement("div");
    ramp.className = "legend-ramp";
    ramp.setAttribute("aria-label", candidate.label);
    for (const [i, color] of palettes[candidate.palette].entries()) {
      const swatch = document.createElement("i");
      swatch.style.background = color;
      swatch.title = `${candidate.label}: ${binLabels[i]} percentage points`;
      ramp.append(swatch);
    }
    grid.append(ramp);
  }
  container.append(grid);
  const note = document.createElement("p");
  note.className = "legend-note";
  note.textContent =
    "* Overall leader in the supplied final canvass. Shares include every supplied candidate/choice.";
  container.append(note);
  const keys = document.createElement("div");
  keys.className = "state-keys";
  for (const [key, label] of [
    ["tie", "Tie"],
    ["zero", "Zero votes"],
    ["missing", "Missing / unverified"],
    ["ineligible", "No reported contest"],
  ]) {
    const span = document.createElement("span");
    const swatch = document.createElement("i");
    swatch.style.background = states[key];
    span.append(swatch, document.createTextNode(label));
    keys.append(span);
  }
  const reservation = document.createElement("span");
  reservation.textContent = "Reservation boundary";
  reservation.className = "reservation-key";
  reservation.style.setProperty("--reservation-color", reservationStyle.color);
  keys.append(reservation);
  container.append(keys);
}
