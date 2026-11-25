"""Independent GEOS audit; install shapely and pyproj in a GIS virtualenv.

Run after `python scripts/prepare-history-geometry.py`. No data downloads.
"""
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path
from shapely.geometry import shape
from shapely.ops import transform
from pyproj import Transformer

from shapely import make_valid
from shapely.ops import unary_union
import importlib.util
spec = importlib.util.spec_from_file_location('prepare', Path(__file__).with_name('prepare-history-geometry.py'))
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)
decode, polygon_parts = prepare.decode, prepare.polygon_parts

project = Transformer.from_crs(4326, 32100, always_xy=True).transform
reports = []
for year in [2022, 2024]:
    original = decode(year)
    path = Path(f'sources/history/{year}/precincts.geojson')
    prepared = json.loads(path.read_text())
    assert len(original['features']) == len(prepared['features'])
    invalid, repairs, distances = [], [], []
    for raw, result in zip(original['features'], prepared['features']):
        assert raw['properties'] == result['properties']
        a, b = shape(raw['geometry']), shape(result['geometry'])
        if not b.is_valid or b.is_empty: invalid.append(raw['properties']['NAME'])
        pa,pb = transform(project,a),transform(project,b)
        distance = pa.hausdorff_distance(pb)
        distances.append(distance)
        if not a.is_valid:
            repairs.append({'county': raw['properties']['COUNTY'], 'number': raw['properties']['NUMBER'], 'name': raw['properties']['NAME'], 'hausdorffMeters': distance})
        footprint = unary_union(polygon_parts(make_valid(a))) if not a.is_valid else a
        assert footprint.symmetric_difference(b).area < 1e-12, (year, raw['properties']['NAME'])
    report = {'year':year,'featureCount':len(prepared['features']),'preparedSha256':hashlib.sha256(path.read_bytes()).hexdigest(),
              'invalid':invalid,'repairedSourceRings':repairs,'maxHausdorffMeters':max(distances),'passed':not invalid,
              'method':'GEOS make_valid, retain polygonal parts and discard only zero-area linework. No simplification, gap filling or overlap reassignment. Every repaired output equals the original valid polygonal footprint. Raw Hausdorff distance includes discarded dangling spikes.'}
    assert report['passed']
    Path(f'sources/history/{year}/geometry-audit.json').write_text(json.dumps(report,indent=2)+'\n')
    print(year, 'valid',len(prepared['features']),'source repairs',len(repairs),'max distance',max(distances))
