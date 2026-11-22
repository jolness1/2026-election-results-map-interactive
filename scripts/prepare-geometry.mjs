import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import mapshaper from 'mapshaper';
import { validateGeometry, precinctId } from './election-lib.mjs';
const out = process.argv[2] || 'sources/geometry/prepared';
mkdirSync(out, { recursive: true });
const report = { source: 'Montana State Library MSDI Administrative Boundaries MapServer', vintage: '2026-05-06', retrieved: '2026-11-22', sourceCRS: 'EPSG:6514', outputCRS: 'EPSG:4326', transform: 'ArcGIS query outSR=4326', simplification: 'Mapshaper shared topology weighted interval=25 meters, keep-shapes, automatic intersection repair; 6 decimal places', layers: [] };
for (const name of ['precincts', 'counties', 'state', 'districts', 'reservations', 'psc']) {
  const file = `sources/geometry/${name}-original.geojson.gz`;
  const raw = gunzipSync(readFileSync(file)).toString();
  const data = validateGeometry(JSON.parse(raw), name !== 'state');
  const ids = new Set();
  if (name === 'precincts') for (const f of data.features) {
    f.id = precinctId(f.properties.COUNTYFP20, f.properties.NUMBER);
    if (ids.has(f.id)) throw new Error(`Duplicate geometry ${f.id}`); ids.add(f.id);
  }
  const output = await mapshaper.applyCommands('-i input.geojson -simplify weighted interval=25 keep-shapes -o output.geojson format=geojson precision=0.000001', { 'input.geojson': JSON.stringify(data) });
  const text = output['output.geojson'].toString();
  const result = validateGeometry(JSON.parse(text), name !== 'state');
  if (result.features.length !== data.features.length) throw new Error('Simplification removed a feature');
  writeFileSync(`${out}/${name}.geojson`, text);
  report.layers.push({ name, sourceBytes: Buffer.byteLength(raw), compressedSourceBytes: readFileSync(file).length, outputBytes: Buffer.byteLength(text), featureCount: result.features.length, geometryTypes: [...new Set(result.features.map(f=>f.geometry.type))] });
}
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
