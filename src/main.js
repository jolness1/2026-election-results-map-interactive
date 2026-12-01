import "mapbox-gl/dist/mapbox-gl.css";
import "./style.css";
import { config } from "./config.js";
import {
  fetchJSON,
  validateIndex,
  validateProvenance,
  validateYears,
  resultLoader,
} from "./data/load.js";
import { validateBoundaries, validatePrecincts } from "./data.js";
import { calculate, aggregateVotes } from "./election/calculations.js";
import { colorFor, states } from "./election/colors.js";
import { renderLegend } from "./ui/legend.js";
import { positionTooltip } from "./ui/tooltip-position.js";
import { resultContent, presentation } from "./ui/results.js";
const $ = (s) => document.querySelector(s);
const yearCache = new Map();
let electionMap,
  index,
  geography,
  features,
  loadResults,
  currentRace,
  currentData,
  years,
  currentYear = "2026",
  requestedYear = "2026",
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
document.title = `${config.title} · Montana Free Press`;
$("#app").setAttribute("aria-label", config.title);
$("#instructions").textContent = config.instructions;
function renderRaceOptions() {
  const select = $("#race");
  select.replaceChildren(
    ...index.races.map((race) => new Option(race.label, race.id)),
  );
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
  selectionOrigin = origin || document.querySelector(".mapboxgl-canvas");
  const f = features.get(id);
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
  selectionOrigin = origin || document.querySelector(".mapboxgl-canvas");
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
  updateSelectionOutline();
  renderDetails();
  hideTooltip();
  announce("Selection cleared. Montana totals displayed.");
  (selectionOrigin?.isConnected && !selectionOrigin.disabled
    ? selectionOrigin
    : document.querySelector(".mapboxgl-canvas") || $("#race")
  ).focus({
    preventScroll: true,
  });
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
  const key = `${currentYear}:${currentRace.id}:${info.kind}:${info.id}`;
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
async function changeRace(id, comparisonFallback = "") {
  if (requestedYear !== currentYear) return;
  const race = index.races.find((r) => r.id === id && r.suitable);
  if (!race) return;
  const request = ++revision;
  currentRace = race;
  comparisonNote(comparisonFallback);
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
    const colors = new Map(),
      partColors = new Map();
    for (const f of geography.precincts.features) {
      const record = data.records[f.id];
      const result = presentation(record, f, race);
      const color =
        !data.records[f.id] && f.properties.resultPrecinct !== null
          ? states.ineligible
          : colorFor(result, race);
      colors.set(f.id, record?.districtPartId ? states.ineligible : color);
      if (record?.districtPartId) partColors.set(record.districtPartId, color);
    }
    electionMap?.setPresentation(colors, race, data.districtParts, partColors);
    renderLegend($("#legend"), race, data);
    renderDetails();
    status("");
    announce(
      `${currentYear} ${race.label} loaded. ${comparisonFallback ? comparisonFallback + " " : ""}Colors show the lead over the next candidate in percentage points.`,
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
function comparisonNote(extra = "") {
  const note = $("#comparison-note");
  note.hidden = !config.enableYearComparison;
  note.textContent = `${extra ? extra + " " : ""}${currentYear} precinct boundaries. Contests and precincts differ by year; compare county totals for consistent geography.`;
}
function renderProvenance(provenance, base, year) {
  validateProvenance(provenance, year);
  const date = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${provenance.source.receivedDate}T00:00:00Z`));
  $("#source-status").textContent =
    `${year} · Final canvass · CSV received ${date}`;
  const methodology = $("#year-methodology");
  methodology.replaceChildren();
  for (const text of [
    provenance.reporting?.header,
    ...(provenance.caveats || []),
    ...(provenance.sourceDownloads || []),
  ].filter(Boolean)) {
    const p = document.createElement("p");
    p.textContent = text;
    methodology.append(p);
  }
  $("#current-methodology").hidden = year !== "2026";
  for (const link of document.querySelectorAll("[data-report]"))
    link.href = new URL(
      `./data/${base}${link.dataset.report}`,
      document.baseURI,
    );
}
function loadYear(definition) {
  if (!yearCache.has(definition.id)) {
    const base = definition.base;
    yearCache.set(
      definition.id,
      Promise.all([
        fetchJSON(`${base}races.json`).then(validateIndex),
        fetchJSON(`${base}precincts.geojson`).then(validatePrecincts),
        fetchJSON(`${base}provenance.json`),
      ])
        .then(([index, precincts, provenance]) => {
          if (String(index.year) !== definition.id)
            throw new Error(
              "The contest index belongs to a different election year.",
            );
          validateProvenance(provenance, definition.id);
          return {
            index,
            precincts,
            provenance,
            loadResults: resultLoader(
              new Set(precincts.features.map((f) => f.id)),
              null,
              base,
            ),
          };
        })
        .catch((e) => {
          yearCache.delete(definition.id);
          throw e;
        }),
    );
  }
  return yearCache.get(definition.id);
}
async function changeYear(id) {
  const definition = years.years.find((y) => y.id === id);
  if (!definition) return;
  const request = ++revision;
  const previousRace = currentRace;
  requestedYear = id;
  $("#race").disabled = true;
  // Precinct IDs do not imply continuity across elections. Retain only the county.
  if (selectedId)
    selectedCounty = features.get(selectedId)?.properties.countyFips || null;
  selectedId = null;
  explicitPrecinct = false;
  hoveredCounty = null;
  currentData = null;
  summaries.clear();
  hideTooltip();
  updateSelectionOutline();
  electionMap?.setPresentation(new Map(), null);
  $("#legend").textContent = `Loading ${id} election…`;
  $("#legend").setAttribute("aria-busy", "true");
  $("#details").textContent = `Loading ${id} election results…`;
  $("#source-status").textContent = `Loading ${id} source information…`;
  $("#year-methodology").replaceChildren();
  $("#current-methodology").hidden = true;
  $("#comparison-note").textContent = `Loading ${id} election-year boundaries…`;
  status(`Loading ${id} election…`);
  try {
    const context = await loadYear(definition);
    if (request !== revision) return;
    index = context.index;
    geography.precincts = context.precincts;
    features = new Map(context.precincts.features.map((f) => [f.id, f]));
    loadResults = context.loadResults;
    currentYear = id;
    const title = config.title.replace("2026", id);
    document.title = `${title} · Montana Free Press`;
    $("#app").setAttribute("aria-label", title);
    currentRace =
      index.races.find((r) => r.id === previousRace?.id) ||
      index.races.find((r) => r.id === index.defaultRace);
    renderRaceOptions();
    renderProvenance(context.provenance, definition.base, id);
    const fallback =
      previousRace && previousRace.id !== currentRace.id
        ? `${previousRace.label} is unavailable in ${id}; showing ${currentRace.label}.`
        : "";
    comparisonNote(fallback);
    await electionMap?.replacePrecincts(context.precincts);
    if (request !== revision) return;
    updateSelectionOutline();
    $("#race").disabled = false;
    await changeRace(currentRace.id, fallback);
  } catch (e) {
    if (request !== revision) return;
    status(`${e.message} Select an election year to retry.`);
    $("#legend").textContent = `${id}: election data unavailable.`;
    $("#legend").setAttribute("aria-busy", "false");
    $("#details").textContent = `Results unavailable for ${id}.`;
    $("#source-status").textContent = `${id} election data unavailable`;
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
  renderProvenance(provenance, "", "2026");
  years = validateYears(await fetchJSON("years.json"));
  $("#year-control").hidden = !config.enableYearComparison;
  $("#year").replaceChildren(
    ...years.years.map((y) => new Option(y.label, y.id)),
  );
  $("#year").value = currentYear;
  $("#year").disabled = false;
  yearCache.set(
    "2026",
    Promise.resolve({ index, precincts, provenance, loadResults }),
  );
  comparisonNote();
  currentRace = index.races.find((r) => r.id === index.defaultRace);
  renderRaceOptions();
  $("#race").disabled = false;
  const token = import.meta.env.VITE_MAPBOX_TOKEN?.trim();
  if (!token) {
    mapStatus(
      "Map unavailable: set VITE_MAPBOX_TOKEN in .env.local, then restart or rebuild. Statewide/contest-wide results remain available in the results panel.",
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
        onKeyboardStatus: announce,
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
$("#year").addEventListener("change", (e) => changeYear(e.target.value));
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
