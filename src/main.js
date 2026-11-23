import "mapbox-gl/dist/mapbox-gl.css";
import "./style.css";
import { config } from "./config.js";
import { fetchJSON, validateIndex, resultLoader } from "./data/load.js";
import { validateBoundaries, validatePrecincts } from "./data.js";
import { calculate, aggregateVotes } from "./election/calculations.js";
import { colorFor, states } from "./election/colors.js";
import { renderLegend } from "./ui/legend.js";
import { positionTooltip } from "./ui/tooltip-position.js";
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
  selectedCounty = null,
  hoveredCounty = null,
  detailMode = "county",
  explicitPrecinct = false,
  summaries = new Map(),
  tooltipKey = null,
  tooltipPosition = null,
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
function countyName(id) {
  const county = geography?.counties.features.find(
    (f) => f.properties.FIPS === id,
  );
  return county?.properties.NAMELABEL || county?.properties.NAME || "Unknown";
}
function renderDetails() {
  if (!currentRace) return;
  const showPrecinct =
    selectedId && (detailMode === "precinct" || explicitPrecinct);
  const county = showPrecinct
    ? null
    : hoveredCounty ||
      selectedCounty ||
      (selectedId ? features.get(selectedId).properties.countyFips : null);
  const scope = showPrecinct
    ? "Precinct"
    : county
      ? "County"
      : currentRace.jurisdictionCounties.length === 56
        ? "Statewide"
        : "Contest-wide";
  const title = showPrecinct
    ? titleFor(features.get(selectedId))
    : county
      ? `${countyName(county)} County`
      : "Montana totals";
  $("#details-label").textContent = `${scope} results`;
  $("#close-details").hidden = !(selectedId || selectedCounty);
  const container = $("#details");
  if (!currentData) {
    container.replaceChildren();
    const h = document.createElement("h2");
    h.textContent = title;
    const p = document.createElement("p");
    p.textContent = `Loading ${currentRace.label}…`;
    container.append(h, p);
    return;
  }
  const result = showPrecinct
    ? presentation(
        currentData.records[selectedId],
        features.get(selectedId),
        currentRace,
      )
    : summaries.get(county || "statewide") || calculate(null);
  resultContent(container, { title, race: currentRace, result, scope });
}
function updateSelectionOutline() {
  const precinct =
    selectedId && (detailMode === "precinct" || explicitPrecinct);
  electionMap?.select(precinct ? selectedId : null);
  electionMap?.selectCounty(
    precinct
      ? null
      : selectedCounty ||
          (selectedId ? features.get(selectedId).properties.countyFips : null),
  );
}
function selectPrecinct(id, origin) {
  if (!features.has(id)) return;
  selectedId = id;
  selectedCounty = null;
  hoveredCounty = null;
  explicitPrecinct = true;
  selectionOrigin = origin || $("#precinct");
  const f = features.get(id);
  $("#county").value = f.properties.countyFips;
  populatePrecincts();
  $("#precinct").value = id;
  updateSelectionOutline();
  renderDetails();
  announce(
    `${titleFor(f)} selected. ${currentRace.label} precinct results are available.`,
  );
}
function selectCounty(id, origin) {
  selectedId = null;
  selectedCounty = id || null;
  hoveredCounty = null;
  explicitPrecinct = false;
  selectionOrigin = origin || $("#county");
  $("#county").value = id || "";
  populatePrecincts();
  updateSelectionOutline();
  renderDetails();
  announce(
    id
      ? `${countyName(id)} County selected. ${currentRace.label} county results are available.`
      : `${currentRace.label} Montana totals displayed.`,
  );
}
function clearSelection() {
  selectedId = null;
  selectedCounty = null;
  hoveredCounty = null;
  explicitPrecinct = false;
  $("#county").value = "";
  populatePrecincts();
  updateSelectionOutline();
  renderDetails();
  hideTooltip();
  announce("Selection cleared. Montana totals displayed.");
  (selectionOrigin?.isConnected && !selectionOrigin.disabled
    ? selectionOrigin
    : $("#county")
  ).focus({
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
  tooltipKey = null;
  tooltipPosition = null;
}
function hover(info) {
  const nextCounty = info?.kind === "county" ? info.id : null;
  if (nextCounty !== hoveredCounty) {
    hoveredCounty = nextCounty;
    if (detailMode === "county" && !explicitPrecinct) renderDetails();
  }
  if (!info || !currentData) {
    hideTooltip();
    return;
  }
  const key = `${currentRace.id}:${info.kind}:${info.id}`;
  const tooltip = $("#tooltip");
  if (tooltipKey !== key) {
    const f = info.kind === "precinct" ? features.get(info.id) : null;
    const result =
      info.kind === "county"
        ? summaries.get(info.id) || calculate(null)
        : presentation(currentData.records[info.id], f, currentRace);
    resultContent(tooltip, {
      title: f ? titleFor(f) : `${countyName(info.id)} County`,
      race: currentRace,
      result,
      scope: info.kind === "county" ? "County" : "Precinct",
      compact: true,
      countyLabel: `${f ? f.properties.county : countyName(info.id)} County`,
      precinctLabel: f
        ? f.properties.resultPrecinct || f.properties.name
        : null,
      wilderness: f?.id === "30029-000056",
    });
    tooltipKey = key;
  }
  tooltip.hidden = false;
  const stage = $(".map-viewport");
  if (
    !tooltipPosition ||
    tooltipPosition.key !== key ||
    (info.point.x >= tooltipPosition.left - 8 &&
      info.point.x <= tooltipPosition.left + tooltipPosition.width + 8 &&
      info.point.y >= tooltipPosition.top - 8 &&
      info.point.y <= tooltipPosition.top + tooltipPosition.height + 8)
  ) {
    const stageRect = stage.getBoundingClientRect();
    const controls = [
      ...stage.querySelectorAll(
        "#reset-map, .mapboxgl-ctrl-top-right .mapboxgl-ctrl, .mapboxgl-ctrl-bottom-left .mapboxgl-ctrl, .mapboxgl-ctrl-bottom-right .mapboxgl-ctrl",
      ),
    ]
      .filter((e) => !e.hidden)
      .map((e) => {
        const r = e.getBoundingClientRect();
        return {
          left: r.left - stageRect.left,
          top: r.top - stageRect.top,
          right: r.right - stageRect.left,
          bottom: r.bottom - stageRect.top,
        };
      });
    const protectedBounds = [];
    if (selectedId) {
      const precinctScope = detailMode === "precinct" || explicitPrecinct;
      protectedBounds.push(
        electionMap?.getScreenBounds(
          precinctScope ? "precinct" : "county",
          precinctScope
            ? selectedId
            : features.get(selectedId).properties.countyFips,
        ),
      );
    }
    if (selectedCounty)
      protectedBounds.push(
        electionMap?.getScreenBounds("county", selectedCounty),
      );
    tooltipPosition = {
      key,
      width: tooltip.offsetWidth,
      height: tooltip.offsetHeight,
      ...positionTooltip({
        point: info.point,
        width: tooltip.offsetWidth,
        height: tooltip.offsetHeight,
        viewport: { width: stage.clientWidth, height: stage.clientHeight },
        bounds: electionMap?.getScreenBounds(info.kind, info.id),
        protectedBounds: protectedBounds.filter(Boolean),
        controls,
      }),
    };
  }
  tooltip.style.left = `${tooltipPosition.left}px`;
  tooltip.style.top = `${tooltipPosition.top}px`;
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
    summaries = new Map(
      Object.entries(data.counties).map(([id, record]) => [
        id,
        calculate(record.votes),
      ]),
    );
    summaries.set("statewide", aggregateVotes(Object.values(data.counties)));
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
    $("#details").textContent = `Results unavailable for ${race.label}.`;
  } finally {
    if (request === revision) $("#legend").setAttribute("aria-busy", "false");
  }
}
async function start() {
  status("Loading election data…");
  const indexPromise = fetchJSON("races.json").then(validateIndex);
  // Start the default contest request as soon as its index arrives, alongside geography.
  const defaultResultsPromise = indexPromise.then((index) =>
    fetchJSON(index.races.find((r) => r.id === index.defaultRace).resultsPath),
  );
  const [
    rawIndex,
    defaultResults,
    precincts,
    counties,
    state,
    reservations,
    provenance,
  ] = await Promise.all([
    indexPromise,
    defaultResultsPromise,
    ...[
      "precincts.geojson",
      "counties.geojson",
      "state.geojson",
      "reservations.geojson",
      "provenance.json",
    ].map(fetchJSON),
  ]);
  index = rawIndex;
  geography = {
    precincts: validatePrecincts(precincts),
    counties: validateBoundaries(counties),
    state: validateBoundaries(state, true),
    reservations: validateBoundaries(reservations),
  };
  features = new Map(precincts.features.map((f) => [f.id, f]));
  loadResults = resultLoader(new Set(features.keys()), {
    race: index.races.find((r) => r.id === index.defaultRace),
    data: defaultResults,
  });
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
        onSelectCounty: selectCounty,
        onScaleChange: (mode) => {
          if (mode !== detailMode) {
            detailMode = mode;
            explicitPrecinct = false;
            hoveredCounty = null;
            updateSelectionOutline();
            renderDetails();
          }
        },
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
$("#county").addEventListener("change", (e) =>
  selectCounty(e.target.value, e.target),
);
$("#precinct").addEventListener("change", (e) => {
  if (e.target.value) selectPrecinct(e.target.value, e.target);
  else selectCounty($("#county").value, e.target);
});
$("#close-details").addEventListener("click", clearSelection);
$("#detail-panel").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && (selectedId || selectedCounty)) {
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
