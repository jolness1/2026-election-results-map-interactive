import mapboxgl from "mapbox-gl";
import { config } from "./config.js";
import { states, reservationStyle } from "./election/colors.js";
import { fetchJSON } from "./data/load.js";
import { validateBoundaries } from "./data.js";
const empty = () => ({ type: "FeatureCollection", features: [] });

export function createElectionMap({
  token,
  geography,
  onSelect,
  onSelectCounty,
  onScaleChange,
  onKeyboardStatus,
  onHover,
  onStatus,
}) {
  const stage = document.querySelector(".map-viewport");
  const resetControl = document.querySelector("#reset-map");
  let fittedCamera = null;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canHover = matchMedia("(hover: hover)");
  let ready = false,
    settled = false,
    selected = null,
    selectedCounty = null,
    hoveredKey = null;
  let overview = true,
    colors = new Map(),
    race = null,
    hoverFrame = 0,
    pendingPoint = null;
  let partData = null,
    partDistrict = "",
    partColors = new Map();
  const partFeatures = new Map(),
    appliedPartColors = new Map();
  const partFor = (id) =>
    partDistrict && partColors.has(`${id}-cd${partDistrict}`)
      ? partFeatures.get(`${id}-cd${partDistrict}`)
      : null;
  const appliedColors = new Map(),
    boundaryLoads = new Map();
  const compactPrecincts = (data) => ({
    ...data,
    features: data.features.map((f) => ({
      ...f,
      properties: { id: f.id, countyFips: f.properties.countyFips },
    })),
  });
  const featureLookup = new Map([
    ...geography.precincts.features.map((f) => [`precinct:${f.id}`, f]),
    ...geography.counties.features.map((f) => [
      `county:${f.properties.FIPS}`,
      f,
    ]),
  ]);
  const geographicBounds = new Map();
  function getScreenBounds(kind, id) {
    const part = kind === "precinct" ? partFor(id) : null;
    const key = part ? `part:${part.id}` : `${kind}:${id}`;
    const feature = part || featureLookup.get(key);
    if (!feature) return null;
    if (!geographicBounds.has(key)) {
      const bounds = [Infinity, Infinity, -Infinity, -Infinity];
      const polygons =
        feature.geometry.type === "Polygon"
          ? [feature.geometry.coordinates]
          : feature.geometry.coordinates;
      for (const polygon of polygons)
        for (const ring of polygon)
          for (const [lon, lat] of ring) {
            bounds[0] = Math.min(bounds[0], lon);
            bounds[1] = Math.min(bounds[1], lat);
            bounds[2] = Math.max(bounds[2], lon);
            bounds[3] = Math.max(bounds[3], lat);
          }
      geographicBounds.set(key, bounds);
    }
    const [west, south, east, north] = geographicBounds.get(key);
    // This map is north-up Mercator without pitch/rotation, so two corners suffice.
    const a = map.project([west, south]),
      b = map.project([east, north]);
    return { left: a.x, top: b.y, right: b.x, bottom: a.y };
  }
  const cutoff = () => (stage.clientWidth > 600 ? 6 : 4.5);
  const scale = () => (map.getZoom() < cutoff() ? "county" : "precinct");
  const viewPadding = () => (stage.clientWidth < 400 ? 12 : 24);
  const map = new mapboxgl.Map({
    container: "map",
    accessToken: token,
    style: config.basemap,
    projection: "mercator",
    bounds: config.bounds,
    fitBoundsOptions: {
      padding: viewPadding(),
      duration: 0,
      retainPadding: false,
    },
    minZoom: 0,
    maxZoom: 14,
    attributionControl: true,
    customAttribution: "Boundaries: Montana State Library",
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    cooperativeGestures: true,
    renderWorldCopies: false,
    trackResize: false,
  });
  map.touchZoomRotate.disableRotation();
  function updateResetControl() {
    if (!fittedCamera) return;
    const center = map.getCenter();
    const target = mapboxgl.LngLat.convert(fittedCamera.center);
    const atOpeningView =
      Math.abs(map.getZoom() - fittedCamera.zoom) < 1e-6 &&
      Math.abs(center.lng - target.lng) < 1e-6 &&
      Math.abs(center.lat - target.lat) < 1e-6;
    resetControl.hidden = !ready || (atOpeningView && !selected && !selectedCounty);
  }
  function updateMinimumZoom() {
    // Recompute both constraints for the actual frame; tight state bounds alone
    // would force a phone to zoom in and clip the opening statewide view.
    map.setMaxBounds(null);
    map.setMinZoom(0);
    const camera = map.cameraForBounds(config.bounds, {
      padding: viewPadding(),
    });
    if (camera && Number.isFinite(camera.zoom)) {
      fittedCamera = camera;
      const center = mapboxgl.MercatorCoordinate.fromLngLat(camera.center);
      const worldSize = 512 * 2 ** camera.zoom;
      const halfWidth = map.getCanvas().clientWidth / (2 * worldSize);
      const halfHeight = map.getCanvas().clientHeight / (2 * worldSize);
      // Tiny numerical tolerance prevents the bounds constraint adding a
      // fractional zoom step above the existing exact minimum.
      const epsilon = 1e-12;
      const southwest = new mapboxgl.MercatorCoordinate(
        center.x - halfWidth - epsilon,
        center.y + halfHeight + epsilon,
      ).toLngLat();
      const northeast = new mapboxgl.MercatorCoordinate(
        center.x + halfWidth + epsilon,
        center.y - halfHeight - epsilon,
      ).toLngLat();
      map.setMaxBounds([southwest, northeast]);
      map.setMinZoom(camera.zoom);
    }
    return camera;
  }
  const openingCamera = updateMinimumZoom();
  if (openingCamera)
    map.jumpTo({ ...openingCamera, zoom: map.getMinZoom(), padding: 0 });
  map.keyboard.disableRotation();
  map.addControl(
    new mapboxgl.NavigationControl({ showCompass: false }),
    "top-right",
  );
  map
    .getCanvas()
    .setAttribute(
      "aria-label",
      "Montana election map. Arrow keys pan; plus and minus zoom. Select a county at overview or a precinct when zoomed in. Use Enter or Space to select the area under the center crosshair.",
    );
  const timer = setTimeout(() => {
    if (!settled)
      onStatus(
        "The map is taking longer than expected. Check your connection and Mapbox token. Text results remain available below.",
      );
  }, 15000);
  map.on("error", () =>
    onStatus(
      "Map content could not load. Check the connection and VITE_MAPBOX_TOKEN configuration. Text results remain available below.",
    ),
  );
  function filter(id, property, value) {
    map.setFilter(id, ["==", ["get", property], value || ""]);
  }
  function highlightPrecinct(kind, id) {
    const part = partFor(id);
    filter(`precinct-${kind}`, "id", part ? "" : id);
    filter(`precinct-part-${kind}`, "id", part?.id || "");
  }
  function clearHover() {
    cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
    pendingPoint = null;
    if (ready && hoveredKey) {
      highlightPrecinct("hover", "");
      filter("county-hover", "FIPS", "");
    }
    hoveredKey = null;
    map.getCanvas().style.cursor = "";
    onHover(null);
  }
  function loadBoundary(name) {
    if (!boundaryLoads.has(name))
      boundaryLoads.set(
        name,
        fetchJSON(`${name}.geojson`)
          .then(validateBoundaries)
          .then((data) => {
            // A late outline load never changes the selected contest or its filter.
            if (!destroyed) map.getSource(name)?.setData(data);
          })
          .catch(() => {
            boundaryLoads.delete(name);
            if (!destroyed)
              onStatus(
                "The selected contest boundary could not load. Results remain available.",
              );
          }),
      );
  }
  function borders() {
    if (!ready) return;
    const congress = race?.historical
      ? ""
      : race?.id === "us-house-west"
        ? "1"
        : race?.id === "us-house-east"
          ? "2"
          : "";
    const psc =
      !race?.historical && race?.id.startsWith("psc-") ? race.id.slice(4) : "";
    filter("contest-congress-outline", "DistrictNumber", congress);
    filter("contest-psc-outline", "DistrictNumber", psc);
    if (congress) loadBoundary("districts");
    if (psc) loadBoundary("psc");
  }
  function applyColors() {
    if (!ready) return;
    for (const f of geography.precincts.features) {
      const color = colors.get(f.id) || states.missing;
      if (appliedColors.get(f.id) !== color) {
        map.setFeatureState({ source: "precincts", id: f.id }, { color });
        appliedColors.set(f.id, color);
      }
    }
    for (const f of partFeatures.values()) {
      const color = partColors.get(f.id) || states.ineligible;
      if (appliedPartColors.get(f.id) !== color) {
        map.setFeatureState(
          { source: "congressional-parts", id: f.id },
          { color },
        );
        appliedPartColors.set(f.id, color);
      }
    }
    const partFilter = [
      "all",
      ["==", ["get", "district"], partDistrict],
      ["in", ["get", "id"], ["literal", [...partColors.keys()]]],
    ];
    map.setFilter("precinct-part-fills", partFilter);
    map.setFilter("precinct-part-outlines", partFilter);
    highlightPrecinct("selected", selected);
    borders();
  }
  function hit(point) {
    const kind = scale();
    const hits = map.queryRenderedFeatures(point, {
      layers:
        kind === "county"
          ? ["county-hit-areas"]
          : ["precinct-part-fills", "precinct-fills"],
    });
    const piece = hits.find((f) => f.layer.id === "precinct-part-fills");
    if (piece)
      return { kind: "precinct", id: piece.properties.parentId, point };
    const f = hits[0];
    // Share county eligibility across hover, pointer and keyboard selection.
    if (kind === "county" && f && race?.district &&
        !race.jurisdictionCounties.includes(f.properties.FIPS)) return null;
    if (kind === "precinct" && f && race?.district &&
        (!race.jurisdictionCounties.includes(f.properties.countyFips) ||
          colors.get(f.id) === states.ineligible)) return null;
    // The opposite district's portion is ineligible for the selected contest.
    if (kind === "precinct" && f && partFor(f.id)) return null;
    return f
      ? { kind, id: kind === "county" ? f.properties.FIPS : f.id, point }
      : null;
  }
  function renderHover() {
    hoverFrame = 0;
    if (!pendingPoint || map.isMoving() || !canHover.matches) return;
    const info = hit(pendingPoint);
    if (!info) {
      clearHover();
      return;
    }
    const key = `${info.kind}:${info.id}`;
    if (key !== hoveredKey) {
      highlightPrecinct("hover", info.kind === "precinct" ? info.id : "");
      filter("county-hover", "FIPS", info.kind === "county" ? info.id : "");
      hoveredKey = key;
    }
    map.getCanvas().style.cursor = "pointer";
    onHover(info);
  }
  map.on("load", () => {
    for (const layer of map.getStyle().layers || [])
      if (/road|bridge|tunnel|poi|transit|airport|building/i.test(layer.id))
        map.setLayoutProperty(layer.id, "visibility", "none");
    for (const [name, data] of Object.entries({
      ...geography,
      districts: empty(),
      psc: empty(),
      "congressional-parts": partData || empty(),
    })) {
      // Keep complete audit properties in published files; send only render keys to the tile worker.
      const compact = {
        ...data,
        features: data.features.map((f) => ({
          ...f,
          properties:
            name === "precincts"
              ? { id: f.id, countyFips: f.properties.countyFips }
              : name === "counties"
                ? { FIPS: f.properties.FIPS }
                : f.properties,
        })),
      };
      map.addSource(name, {
        type: "geojson",
        data: compact,
        buffer: 16,
        maxzoom: 12,
        ...(["precincts", "congressional-parts"].includes(name)
          ? { promoteId: "id" }
          : {}),
      });
    }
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
      id: "precinct-part-fills",
      type: "fill",
      source: "congressional-parts",
      filter: ["==", ["get", "district"], ""],
      paint: {
        "fill-color": ["coalesce", ["feature-state", "color"], states.missing],
        "fill-opacity": 0.6,
      },
    });
    add({
      id: "precinct-part-outlines",
      type: "line",
      source: "congressional-parts",
      filter: ["==", ["get", "district"], ""],
      paint: { "line-color": "#ffffff", "line-width": 0.6 },
    });
    for (const [kind, width] of [
      ["hover", 2],
      ["selected", 3],
    ])
      add({
        id: `precinct-part-${kind}`,
        type: "line",
        source: "congressional-parts",
        filter: ["==", ["get", "id"], ""],
        paint: { "line-color": "#111111", "line-width": width },
      });
    // Filter highlights to the actual feature instead of drawing every vertex with zero opacity.
    for (const [id, width] of [
      ["precinct-hover", 2],
      ["precinct-selected", 3],
    ])
      add({
        id,
        type: "line",
        source: "precincts",
        filter: ["==", ["get", "id"], ""],
        paint: { "line-color": "#111111", "line-width": width },
      });
    add({
      id: "county-hit-areas",
      type: "fill",
      source: "counties",
      paint: { "fill-opacity": 0, "fill-color": "#ffffff" },
    });
    add({
      id: "county-boundaries",
      type: "line",
      source: "counties",
      paint: { "line-color": "#ffffff", "line-width": 1 },
    });
    for (const id of ["county-hover", "county-selected"])
      add({
        id,
        type: "line",
        source: "counties",
        filter: ["==", ["get", "FIPS"], ""],
        paint: {
          "line-color": id === "county-selected" ? "#111111" : "#555555",
          "line-width": id === "county-selected" ? 4 : 2,
        },
      });
    add({
      id: "reservation-boundary-casing",
      type: "line",
      source: "reservations",
      paint: {
        "line-color": reservationStyle.casing,
        "line-width": reservationStyle.width + 2,
      },
    });
    add({
      id: "reservation-boundaries",
      type: "line",
      source: "reservations",
      paint: {
        "line-color": reservationStyle.color,
        "line-width": reservationStyle.width,
        "line-dasharray": reservationStyle.dash,
      },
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
    // Interactive outlines must remain above every static boundary stroke/casing.
    for (const id of [
      "county-hover",
      "county-selected",
      "precinct-hover",
      "precinct-part-hover",
      "precinct-selected",
      "precinct-part-selected",
    ])
      map.moveLayer(id, before);
    ready = true;
    updateResetControl();
    applyColors();
    select(selected);
    selectCounty(selectedCounty);
    onScaleChange?.(scale());
    map.once("idle", () => {
      settled = true;
      clearTimeout(timer);
      onStatus("");
    });
    map.on("click", (e) => {
      const info = hit(e.point);
      clearHover();
      if (!info) return;
      if (info.kind === "county") onSelectCounty(info.id, map.getCanvas());
      else onSelect(info.id, map.getCanvas());
    });
    map.on("mousemove", (e) => {
      if (!canHover.matches || map.isMoving()) return;
      pendingPoint = e.point;
      if (!hoverFrame) hoverFrame = requestAnimationFrame(renderHover);
    });
  });
  const canvas = map.getCanvas();
  canvas.addEventListener("focus", () => {
    if (canvas.matches(":focus-visible"))
      stage.classList.add("keyboard-explore");
  });
  canvas.addEventListener("blur", () =>
    stage.classList.remove("keyboard-explore"),
  );
  canvas.addEventListener("pointerdown", () =>
    stage.classList.remove("keyboard-explore"),
  );
  canvas.addEventListener("keydown", (event) => {
    stage.classList.add("keyboard-explore");
    if (!ready || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    const info = hit([canvas.clientWidth / 2, canvas.clientHeight / 2]);
    clearHover();
    if (!info) {
      onKeyboardStatus?.(
        "No election area at the map center. Pan with the arrow keys, then press Enter to select.",
      );
      return;
    }
    if (info.kind === "county") onSelectCounty(info.id, canvas);
    else onSelect(info.id, canvas);
  });
  canvas.addEventListener("mouseleave", clearHover);
  map.on("movestart", (e) => {
    clearHover();
    if (e.originalEvent && e.originalEvent.type !== "resize") overview = false;
  });
  map.on("zoomend", () => {
    if (ready) onScaleChange?.(scale());
  });
  map.on("move", updateResetControl);
  map.on("moveend", () => {
    // A constrained drag at the floor is still the full-state overview, so
    // rotating a phone afterward should continue to refit the entire state.
    if (Math.abs(map.getZoom() - map.getMinZoom()) < 1e-7) overview = true;
  });
  function select(id) {
    selected = id;
    if (ready) highlightPrecinct("selected", id);
    updateResetControl();
  }
  function selectCounty(id) {
    selectedCounty = id;
    if (ready) filter("county-selected", "FIPS", id);
    updateResetControl();
  }
  function resetView() {
    clearHover();
    overview = true;
    const camera = updateMinimumZoom();
    if (camera)
      map.easeTo({
        ...camera,
        zoom: map.getMinZoom(),
        padding: 0,
        duration: reduced.matches ? 0 : 600,
        retainPadding: false,
      });
  }
  let resizeFrame = 0,
    destroyed = false;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (destroyed) return;
      map.resize();
      const camera = updateMinimumZoom();
      if (overview && camera)
        map.jumpTo({ ...camera, zoom: map.getMinZoom(), padding: 0 });
      updateResetControl();
      if (ready) onScaleChange?.(scale());
    });
  });
  observer.observe(stage);
  return {
    replacePrecincts(precincts) {
      clearHover();
      geography = { ...geography, precincts };
      for (const key of featureLookup.keys())
        if (key.startsWith("precinct:")) featureLookup.delete(key);
      for (const f of precincts.features)
        featureLookup.set(`precinct:${f.id}`, f);
      geographicBounds.clear();
      appliedColors.clear();
      colors = new Map();
      select(null);
      if (!ready) return Promise.resolve();
      map.removeFeatureState({ source: "precincts" });
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          map.off("sourcedata", loaded);
          reject(
            new Error(
              "The election-year boundaries could not load. Select the year again to retry.",
            ),
          );
        }, 15000);
        function loaded(event) {
          if (
            event.sourceId !== "precincts" ||
            !map.isSourceLoaded("precincts")
          )
            return;
          clearTimeout(timeout);
          map.off("sourcedata", loaded);
          applyColors();
          resolve();
        }
        map.on("sourcedata", loaded);
        map.getSource("precincts").setData(compactPrecincts(precincts));
      });
    },
    setPresentation(
      nextColors,
      nextRace,
      nextParts = null,
      nextPartColors = new Map(),
    ) {
      colors = nextColors;
      race = nextRace;
      if (nextParts && nextParts !== partData) {
        partData = nextParts;
        partFeatures.clear();
        for (const f of partData.features) partFeatures.set(f.id, f);
        appliedPartColors.clear();
        geographicBounds.clear();
        if (ready) {
          map.removeFeatureState({ source: "congressional-parts" });
          map.getSource("congressional-parts").setData(partData);
        }
      }
      partDistrict = nextParts ? nextRace?.congressionalDistrict || "" : "";
      partColors = nextPartColors;
      clearHover();
      applyColors();
    },
    select,
    selectCounty,
    getScreenBounds,
    resetView,
    destroy() {
      destroyed = true;
      clearTimeout(timer);
      cancelAnimationFrame(hoverFrame);
      cancelAnimationFrame(resizeFrame);
      observer.disconnect();
      map.remove();
    },
  };
}
