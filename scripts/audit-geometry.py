"""Independent GEOS/PROJ audit. Run after geometry:build; never repairs source shapes."""
import gzip
import hashlib
import json
from pathlib import Path
import shapely
from shapely.geometry import shape
from shapely.ops import unary_union

def transform(function, geometry):
    return shapely.transform(geometry, function, interleaved=False)
from shapely.validation import explain_validity
from pyproj import Transformer

project = Transformer.from_crs(4326, 6514, always_xy=True).transform
report = {'engine': f'Shapely {shapely.__version__}', 'projection': 'EPSG:6514', 'invalid': [], 'layers': []}
for name in ['precincts', 'counties', 'districts', 'psc', 'reservations']:
    original = json.loads(gzip.decompress(Path(f'sources/geometry/{name}-original.geojson.gz').read_bytes()))
    prepared = json.loads(Path(f'sources/geometry/prepared/{name}.geojson').read_text())
    errors = []
    area_errors = []
    for source, output in zip(original['features'], prepared['features']):
        a, b = shape(source['geometry']), shape(output['geometry'])
        for stage, geom in [('source', a), ('prepared', b)]:
            if not geom.is_valid or geom.is_empty:
                report['invalid'].append({'layer': name, 'id': source['properties'].get('OBJECTID'), 'stage': stage, 'reason': explain_validity(geom)})
        a, b = transform(project, a), transform(project, b)
        errors.append(a.hausdorff_distance(b))
        area_errors.append(abs(b.area - a.area) / a.area)
    report['layers'].append({'name': name, 'count': len(prepared['features']), 'preparedSha256': hashlib.sha256(Path(f'sources/geometry/prepared/{name}.geojson').read_bytes()).hexdigest(), 'maxHausdorffMeters': max(errors), 'maxRelativeAreaChange': max(area_errors)})

# Retain diagnostics even when invalid input prevents a coverage union.
Path('docs/geometry-spatial-audit.json').write_text(json.dumps(report,indent=2)+'\n')
if report['invalid']:
    raise SystemExit('Invalid polygons found before coverage union')
precincts = [transform(project, shape(f['geometry'])) for f in json.loads(Path('sources/geometry/prepared/precincts.geojson').read_text())['features']]
counties = [transform(project, shape(f['geometry'])) for f in json.loads(Path('sources/geometry/prepared/counties.geojson').read_text())['features']]
p_union, c_union = unary_union(precincts), unary_union(counties)
source_p = [transform(project,shape(f['geometry'])) for f in json.loads(gzip.decompress(Path('sources/geometry/precincts-original.geojson.gz').read_bytes()))['features']]
source_c = [transform(project,shape(f['geometry'])) for f in json.loads(gzip.decompress(Path('sources/geometry/counties-original.geojson.gz').read_bytes()))['features']]
source_p_union, source_c_union = unary_union(source_p), unary_union(source_c)
report['sourceCoverage'] = {'countyAreaWithoutPrecinctSqKm': source_c_union.difference(source_p_union).area/1e6, 'precinctAreaOutsideCountiesSqKm': source_p_union.difference(source_c_union).area/1e6}
report['countyGaps'] = sorted([{'county': f['properties']['NAME'], 'uncoveredSqKm': g.difference(p_union).area/1e6} for f,g in zip(json.loads(Path('sources/geometry/prepared/counties.geojson').read_text())['features'],counties)],key=lambda x:-x['uncoveredSqKm'])
report['coverage'] = {'precinctUnionSqKm': p_union.area/1e6, 'countyUnionSqKm': c_union.area/1e6, 'countyAreaWithoutPrecinctSqKm': c_union.difference(p_union).area/1e6, 'precinctAreaOutsideCountiesSqKm': p_union.difference(c_union).area/1e6, 'overlapSqKm': (sum(p.area for p in precincts)-p_union.area)/1e6}
report['passed'] = not report['invalid'] and all(x['maxRelativeAreaChange'] <= .02 and x['maxHausdorffMeters'] <= 12 for x in report['layers'])
Path('docs/geometry-spatial-audit.json').write_text(json.dumps(report, indent=2)+'\n')
print(json.dumps(report, indent=2))
if report['invalid']:
    raise SystemExit('Invalid polygons found; publication requires review')
if any(x['maxRelativeAreaChange'] > .02 or x['maxHausdorffMeters'] > 12 for x in report['layers']):
    raise SystemExit('Simplification exceeds conservative distortion thresholds')
