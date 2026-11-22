import "mapbox-gl/dist/mapbox-gl.css";
import "./style.css";
import { config } from "./config.js";
import { fetchJSON, validateIndex, resultLoader } from "./data/load.js";
import { validateBoundaries, validatePrecincts } from "./data.js";
import { calculate } from "./election/calculations.js";
import { colorFor, states } from "./election/colors.js";
import { renderLegend } from "./ui/legend.js";
import { resultContent, presentation } from "./ui/results.js";
const $ = (s) => document.querySelector(s);
let electionMap,
  index,
  geography,
  features,
  loadResults,
  currentRace,
  currentData,
  selectedId = null,
  revision = 0,
  selectionOrigin;
const announce = (text) => {
  $("#announcement").textContent = text;
};
const status = (text) => {
  $("#status").textContent = text;
  $("#status").hidden = !text;
};
const mapStatus = (text) => {
  $("#map-status").textContent = text;
  $("#map-status").hidden = !text;
};
$("#contest-filter").open = !matchMedia("(max-width: 600px)").matches;
$("#title").textContent = config.title;
$("#subtitle").textContent = config.subtitle;
$("#instructions").textContent = config.instructions;
function renderRaceOptions(query = "") {
  const select = $("#race");
  select.replaceChildren();
  const groups = new Map();
  const term = query.trim().toLowerCase();
  for (const race of index.races.filter(
    (r) =>
      !term ||
      `${r.id} ${r.label}`.toLowerCase().includes(term) ||
      r.id === currentRace?.id,
  )) {
    if (!groups.has(race.group)) {
      const optgroup = document.createElement("optgroup");
      optgroup.label = race.group;
      groups.set(race.group, optgroup);
      select.append(optgroup);
    }
    const option = document.createElement("option");
    option.value = race.id;
    option.textContent = `${race.label}${race.suitable ? "" : " — boundary review"}`;
    option.disabled = !race.suitable;
    option.title = race.disabledReason || "";
    groups.get(race.group).append(option);
  }
  if (currentRace) select.value = currentRace.id;
}
function titleFor(feature) {
  return `${feature.properties.county} County · ${feature.properties.resultPrecinct || feature.properties.name}`;
}
function renderDetails() {
  if (!selectedId) return;
  const f = features.get(selectedId);
  const container = $("#details");
  if (!currentData) {
    container.replaceChildren();
    const h = document.createElement("h2");
    h.textContent = titleFor(f);
    const p = document.createElement("p");
    p.textContent = `Loading ${currentRace.label}…`;
    container.append(h, p);
    return;
  }
  resultContent(container, {
    title: titleFor(f),
    race: currentRace,
    result: presentation(currentData.records[selectedId], f, currentRace),
  });
}
function selectPrecinct(id, origin) {
  if (!features.has(id)) return;
  selectedId = id;
  selectionOrigin = origin || $("#precinct");
  const f = features.get(id);
  $("#county").value = f.properties.countyFips;
  populatePrecincts();
  $("#precinct").value = id;
  $("#close-details").hidden = false;
  electionMap?.select(id);
  renderDetails();
  announce(
    `${titleFor(f)} selected. ${currentRace.label} results are below the map.`,
  );
}
function clearSelection() {
  selectedId = null;
  electionMap?.select(null);
  $("#close-details").hidden = true;
  $("#precinct").value = "";
  $("#details").innerHTML =
    "<p>Tap a precinct, or use the county and precinct controls to read its results.</p>";
  announce("Precinct selection cleared.");
  (selectionOrigin?.isConnected ? selectionOrigin : $("#precinct")).focus({
    preventScroll: true,
  });
}
function populatePrecincts() {
  const select = $("#precinct");
  select.replaceChildren(new Option("Choose a precinct", ""));
  for (const f of geography.precincts.features
    .filter((f) => f.properties.countyFips === $("#county").value)
    .sort((a, b) =>
      (a.properties.resultPrecinct || a.properties.name).localeCompare(
        b.properties.resultPrecinct || b.properties.name,
        "en",
        { numeric: true },
      ),
    ))
    select.append(
      new Option(
        f.properties.resultPrecinct || `${f.properties.name} — unverified`,
        f.id,
      ),
    );
  select.disabled = !$("#county").value;
}
function hideTooltip() {
  $("#tooltip").hidden = true;
}
function hover(info) {
  if (!info || !currentData) {
    hideTooltip();
    return;
  }
  const f = info.kind === "precinct" ? features.get(info.id) : null;
  const county =
    info.kind === "county"
      ? geography.counties.features.find((f) => f.properties.FIPS === info.id)
      : null;
  const record =
    info.kind === "county"
      ? currentData.counties[info.id]
      : currentData.records[info.id];
  const result =
    info.kind === "county"
      ? calculate(record?.votes)
      : presentation(record, f, currentRace);
  const tooltip = $("#tooltip");
  resultContent(tooltip, {
    title: f
      ? titleFor(f)
      : `${county?.properties.NAMELABEL || county?.properties.NAME} County`,
    race: currentRace,
    result,
    county: info.kind === "county",
  });
  tooltip.hidden = false;
  const stage = $(".map-viewport");
  tooltip.style.left = `${Math.max(8, Math.min(info.point.x + 16, stage.clientWidth - tooltip.offsetWidth - 8))}px`;
  tooltip.style.top = `${Math.max(8, Math.min(info.point.y + 12, stage.clientHeight - tooltip.offsetHeight - 8))}px`;
}
async function changeRace(id) {
  const race = index.races.find((r) => r.id === id && r.suitable);
  if (!race) return;
  const request = ++revision;
  currentRace = race;
  currentData = null;
  $("#race").value = id;
  $("#legend").textContent = `Loading ${race.label}…`;
  $("#legend").setAttribute("aria-busy", "true");
  hideTooltip();
  electionMap?.setPresentation(new Map(), race);
  renderDetails();
  status(`Loading ${race.label}…`);
  try {
    const data = await loadResults(race);
    if (request !== revision) return;
    currentData = data;
    const colors = new Map();
    for (const f of geography.precincts.features) {
      const result = presentation(data.records[f.id], f, race);
      const color =
        !data.records[f.id] && f.properties.resultPrecinct !== null
          ? states.ineligible
          : colorFor(result, race);
      colors.set(f.id, color);
    }
    electionMap?.setPresentation(colors, race);
    renderLegend($("#legend"), race, data);
    renderDetails();
    status("");
    announce(
      `${race.label} loaded. Colors show the lead over the next candidate in percentage points.`,
    );
  } catch (e) {
    if (request !== revision) return;
    status(`${e.message} Select another contest or reload to retry.`);
    $("#legend").textContent = `${race.label}: results unavailable.`;
    if (selectedId) {
      $("#details").textContent =
        `${titleFor(features.get(selectedId))}: results unavailable for ${race.label}.`;
    }
  } finally {
    if (request === revision) $("#legend").setAttribute("aria-busy", "false");
  }
}
async function start() {
  status("Loading election data…");
  const [
    rawIndex,
    precincts,
    counties,
    state,
    districts,
    reservations,
    psc,
    provenance,
  ] = await Promise.all(
    [
      "races.json",
      "precincts.geojson",
      "counties.geojson",
      "state.geojson",
      "districts.geojson",
      "reservations.geojson",
      "psc.geojson",
      "provenance.json",
    ].map(fetchJSON),
  );
  index = validateIndex(rawIndex);
  geography = {
    precincts: validatePrecincts(precincts),
    counties: validateBoundaries(counties),
    state: validateBoundaries(state, true),
    districts: validateBoundaries(districts),
    reservations: validateBoundaries(reservations),
    psc: validateBoundaries(psc),
  };
  features = new Map(precincts.features.map((f) => [f.id, f]));
  loadResults = resultLoader(new Set(features.keys()));
  if (provenance.status !== "unofficial" || !provenance.processedAt)
    throw new Error("Election provenance/status is invalid.");
  const date = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(provenance.processedAt));
  $("#source-status").textContent =
    `Unofficial · Source processed ${date} · Write-ins excluded`;
  const reportingNote = document.createElement("p");
  reportingNote.textContent = provenance.reporting.header;
  $("#methodology").prepend(reportingNote);
  currentRace = index.races.find((r) => r.id === index.defaultRace);
  renderRaceOptions();
  $("#race").disabled = false;
  $("#race-search").disabled = false;
  for (const f of counties.features
    .slice()
    .sort((a, b) => a.properties.NAME.localeCompare(b.properties.NAME, "en")))
    $("#county").append(
      new Option(
        f.properties.NAMELABEL || f.properties.NAME,
        f.properties.FIPS,
      ),
    );
  $("#county").disabled = false;
  const token = import.meta.env.VITE_MAPBOX_TOKEN?.trim();
  if (!token) {
    mapStatus(
      "Map unavailable: set VITE_MAPBOX_TOKEN in .env.local, then restart or rebuild. You can explore verified results using the county and precinct controls below.",
    );
  } else {
    try {
      mapStatus("Loading map…");
      const { createElectionMap } = await import("./map.js");
      electionMap = createElectionMap({
        token,
        geography,
        onSelect: selectPrecinct,
        onHover: hover,
        onStatus: mapStatus,
      });
      $("#reset-map").disabled = false;
    } catch {
      mapStatus(
        "The map could not start. Enable WebGL and check your Mapbox token. Text results remain available below.",
      );
    }
  }
  await changeRace(currentRace.id);
}
$("#race").addEventListener("change", (e) => changeRace(e.target.value));
$("#race-search").addEventListener("input", (e) => {
  renderRaceOptions(e.target.value);
  announce(
    `${$("#race").options.length} contests match, including the current contest.`,
  );
});
$("#county").addEventListener("change", populatePrecincts);
$("#precinct").addEventListener("change", (e) => {
  if (e.target.value) selectPrecinct(e.target.value, e.target);
});
$("#close-details").addEventListener("click", clearSelection);
$("#detail-panel").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && selectedId) {
    e.preventDefault();
    clearSelection();
  }
});
$("#reset-map").addEventListener("click", () => electionMap?.resetView());
start().catch((e) => {
  status(`Election data could not load. ${e.message}`);
  $("#source-status").textContent = "Election data unavailable";
  mapStatus("");
});
window.addEventListener("pagehide", () => electionMap?.destroy(), {
  once: true,
});
