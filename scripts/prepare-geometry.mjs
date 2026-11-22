import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import mapshaper from "mapshaper";
import { validateGeometry, precinctId } from "./election-lib.mjs";
const out = process.argv[2] || "sources/geometry/prepared";
mkdirSync(out, { recursive: true });
const report = {
  source: "Montana State Library MSDI Administrative Boundaries MapServer",
  vintage: "2026-05-06",
  retrieved: "2026-11-22",
  sourceCRS: "EPSG:6514",
  outputCRS: "EPSG:4326",
  transform: "ArcGIS query outSR=4326",
  simplification:
    "Mapshaper shared topology Douglas-Peucker interval=10 meters, keep-shapes, intersection repair; full coordinate precision; preserve original geometry when part/hole counts change",
  layers: [],
};
for (const name of [
  "precincts",
  "counties",
  "state",
  "districts",
  "reservations",
  "psc",
]) {
  const file = `sources/geometry/${name}-original.geojson.gz`;
  const raw = gunzipSync(readFileSync(file)).toString();
  const data = validateGeometry(JSON.parse(raw), name !== "state");
  const ids = new Set();
  if (name === "precincts")
    for (const f of data.features) {
      f.id = precinctId(f.properties.COUNTYFP20, f.properties.NUMBER);
      if (ids.has(f.id)) throw new Error(`Duplicate geometry ${f.id}`);
      ids.add(f.id);
    }
  const output = await mapshaper.applyCommands(
    "-i input.geojson -simplify dp interval=10 keep-shapes -o output.geojson format=geojson",
    { "input.geojson": JSON.stringify(data) },
  );
  let text = output["output.geojson"].toString();
  const result = validateGeometry(JSON.parse(text), name !== "state");
  if (result.features.length !== data.features.length)
    throw new Error("Simplification removed a feature");
  const structure = (g) =>
    g.type === "Polygon"
      ? [g.coordinates.length]
      : g.type === "MultiPolygon"
        ? g.coordinates.map((p) => p.length)
        : null;
  const retainedOriginals = [];
  const preservation =
    JSON.parse(
      readFileSync("sources/geometry/preserve-originals.json", "utf8"),
    )[name] || [];
  for (let i = 0; i < result.features.length; i++) {
    if (
      preservation.some(
        (p) =>
          p.objectId === data.features[i].properties.OBJECTID &&
          p.county === data.features[i].properties.COUNTY &&
          p.number === data.features[i].properties.NUMBER,
      ) ||
      JSON.stringify(structure(data.features[i].geometry)) !==
        JSON.stringify(structure(result.features[i].geometry))
    ) {
      result.features[i].geometry = data.features[i].geometry;
      retainedOriginals.push(data.features[i].properties.OBJECTID);
    }
  }
  text = JSON.stringify(result);
  writeFileSync(`${out}/${name}.geojson`, text);
  report.layers.push({
    name,
    retainedOriginals,
    sourceBytes: Buffer.byteLength(raw),
    compressedSourceBytes: readFileSync(file).length,
    outputBytes: Buffer.byteLength(text),
    featureCount: result.features.length,
    geometryTypes: [...new Set(result.features.map((f) => f.geometry.type))],
  });
}
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
