import mapboxgl from "mapbox-gl";
import { config } from "./config.js";
import { states } from "./election/colors.js";

export function createElectionMap({
  token,
  geography,
  onSelect,
  onHover,
  onStatus,
}) {
  const stage = document.querySelector(".map-viewport");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let ready = false,
    settled = false,
    selected = null,
    hovered = null,
    overview = true,
    colors = new Map(),
    race = null;
  const map = new mapboxgl.Map({
    container: "map",
    accessToken: token,
    style: config.basemap,
    projection: "mercator",
    bounds: config.bounds,
    fitBoundsOptions: { padding: 24, duration: 0 },
    minZoom: 2,
    maxZoom: 14,
    attributionControl: true,
    customAttribution: "Boundaries: Montana State Library",
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    cooperativeGestures: true,
    renderWorldCopies: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(
    new mapboxgl.NavigationControl({ showCompass: false }),
    "top-right",
  );
  map
    .getCanvas()
    .setAttribute(
      "aria-label",
      "Montana election map. Arrow keys pan; plus and minus zoom. County and precinct controls below provide a keyboard alternative.",
    );
  const timer = setTimeout(() => {
    if (!settled)
      onStatus(
        "The map is taking longer than expected. Check your connection and Mapbox token. Results remain available in the controls below.",
      );
  }, 15000);
  map.on("error", () =>
    onStatus(
      "Map content could not load. Check the connection and VITE_MAPBOX_TOKEN configuration. Text results remain available below.",
    ),
  );
  function setState(id, state) {
    if (ready && id) map.setFeatureState({ source: "precincts", id }, state);
  }
  function clearHover() {
    if (hovered) setState(hovered, { hover: false });
    hovered = null;
    if (ready) map.setFilter("county-hover", ["==", ["get", "FIPS"], ""]);
    map.getCanvas().style.cursor = "";
    onHover(null);
  }
  function borders() {
    if (!ready) return;
    const congress =
      race?.id === "us-house-west"
        ? "1"
        : race?.id === "us-house-east"
          ? "2"
          : "";
    map.setFilter("contest-congress-outline", [
      "==",
      ["get", "DistrictNumber"],
      congress,
    ]);
    map.setFilter("contest-psc-outline", [
      "==",
      ["get", "DistrictNumber"],
      race?.id.startsWith("psc-") ? race.id.slice(4) : "",
    ]);
  }
  function applyColors() {
    if (!ready) return;
    for (const f of geography.precincts.features)
      setState(f.id, { color: colors.get(f.id) || states.missing });
    borders();
  }
  map.on("load", () => {
    // Keep geographic labels and water; suppress competing transport/POI detail.
    for (const layer of map.getStyle().layers || []) {
      if (/road|bridge|tunnel|poi|transit|airport|building/i.test(layer.id))
        map.setLayoutProperty(layer.id, "visibility", "none");
    }
    for (const [name, data] of Object.entries(geography))
      map.addSource(name, {
        type: "geojson",
        data,
        ...(name === "precincts" ? { promoteId: "id" } : {}),
      });
    const before = map
      .getStyle()
      .layers.find(
        (l) => l.type === "symbol" && l.layout?.visibility !== "none",
      )?.id;
    const add = (layer) => map.addLayer(layer, before);
    add({
      id: "precinct-fills",
      type: "fill",
      source: "precincts",
      paint: {
        "fill-color": ["coalesce", ["feature-state", "color"], states.missing],
        "fill-opacity": 0.6,
      },
    });
    add({
      id: "precinct-outlines",
      type: "line",
      source: "precincts",
      paint: {
        "line-color": "#ffffff",
        "line-width": [
          "interpolate",
          ["linear"],
          ["zoom"],
          4,
          0.08,
          8,
          0.5,
          12,
          1,
        ],
      },
    });
    add({
      id: "precinct-hover",
      type: "line",
      source: "precincts",
      paint: {
        "line-color": "#111111",
        "line-width": 2,
        "line-opacity": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          1,
          0,
        ],
      },
    });
    add({
      id: "precinct-selected",
      type: "line",
      source: "precincts",
      paint: {
        "line-color": "#111111",
        "line-width": 3,
        "line-opacity": [
          "case",
          ["boolean", ["feature-state", "selected"], false],
          1,
          0,
        ],
      },
    });
    add({
      id: "county-boundaries",
      type: "line",
      source: "counties",
      paint: { "line-color": "#ffffff", "line-width": 1 },
    });
    add({
      id: "county-hover",
      type: "line",
      source: "counties",
      filter: ["==", ["get", "FIPS"], ""],
      paint: { "line-color": "#111111", "line-width": 2 },
    });
    add({
      id: "reservation-boundaries",
      type: "line",
      source: "reservations",
      paint: { "line-color": "#e6ab02", "line-width": 1.5 },
    });
    add({
      id: "state-boundary",
      type: "line",
      source: "state",
      paint: { "line-color": "#777777", "line-width": 2 },
    });
    for (const [id, source] of [
      ["contest-congress-outline", "districts"],
      ["contest-psc-outline", "psc"],
    ])
      add({
        id,
        type: "line",
        source,
        filter: ["==", ["get", "DistrictNumber"], ""],
        paint: { "line-color": "#222222", "line-width": 2.5 },
      });
    ready = true;
    applyColors();
    if (selected) setState(selected, { selected: true });
    map.once("idle", () => {
      settled = true;
      clearTimeout(timer);
      onStatus("");
    });
    map.on("click", "precinct-fills", (e) => {
      clearHover();
      if (e.features[0]) onSelect(e.features[0].id, map.getCanvas());
    });
    map.on("mousemove", (e) => {
      if (map.isMoving() || !matchMedia("(hover: hover)").matches) return;
      const cutoff = stage.clientWidth > 600 ? 6 : 4.5;
      const precinct = map.queryRenderedFeatures(e.point, {
        layers: ["precinct-fills"],
      })[0];
      if (!precinct) {
        clearHover();
        return;
      }
      if (map.getZoom() < cutoff) {
        if (hovered) setState(hovered, { hover: false });
        hovered = null;
        const county = precinct.properties.countyFips;
        map.setFilter("county-hover", ["==", ["get", "FIPS"], county]);
        onHover({ kind: "county", id: county, point: e.point });
      } else {
        map.setFilter("county-hover", ["==", ["get", "FIPS"], ""]);
        if (hovered !== precinct.id) {
          setState(hovered, { hover: false });
          hovered = precinct.id;
          setState(hovered, { hover: true });
        }
        onHover({ kind: "precinct", id: precinct.id, point: e.point });
      }
      map.getCanvas().style.cursor = "pointer";
    });
  });
  map.getCanvas().addEventListener("mouseleave", clearHover);
  map.on("movestart", (e) => {
    clearHover();
    if (e.originalEvent) overview = false;
  });
  function resetView() {
    overview = true;
    map.fitBounds(config.bounds, {
      padding: stage.clientWidth < 400 ? 12 : 24,
      duration: reduced.matches ? 0 : 600,
      retainPadding: false,
    });
  }
  const observer = new ResizeObserver(() => {
    map.resize();
    if (ready && overview)
      map.fitBounds(config.bounds, {
        padding: stage.clientWidth < 400 ? 12 : 24,
        duration: 0,
        retainPadding: false,
      });
  });
  observer.observe(stage);
  return {
    setPresentation(nextColors, nextRace) {
      colors = nextColors;
      race = nextRace;
      clearHover();
      applyColors();
    },
    select(id) {
      setState(selected, { selected: false });
      selected = id;
      setState(selected, { selected: true });
    },
    resetView,
    destroy() {
      clearTimeout(timer);
      observer.disconnect();
      map.remove();
    },
  };
}
