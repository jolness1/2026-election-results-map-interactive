"""Decode original election-year TopoJSON and repair invalid rings with GEOS.

Optional source-preparation step: requires shapely. Routine data builds use the
committed prepared geometry and its independent audit; no GIS Python required.
"""
import gzip
import json
import subprocess
import tempfile
from pathlib import Path
from shapely import make_valid
from shapely.geometry import shape, mapping
from shapely.ops import unary_union


def polygon_parts(geometry):
    if geometry.geom_type == 'Polygon': return [geometry]
    if hasattr(geometry, 'geoms'):
        return [polygon for child in geometry.geoms for polygon in polygon_parts(child)]
    return []  # Degenerate, zero-area linework is not a precinct polygon.


def decode(year):
    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp)/'original.topojson'
        source.write_bytes(gzip.decompress(Path(f'sources/history/{year}/precincts.topojson.gz').read_bytes()))
        out = Path(temp)/'original.geojson'
        subprocess.run(['node','node_modules/mapshaper/bin/mapshaper','-i',str(source),'-o',str(out),'format=geojson'],check=True,capture_output=True)
        return json.loads(out.read_text())


if __name__ == '__main__':
    for year in [2022,2024]:
        data = decode(year)
        for feature in data['features']:
            source = shape(feature['geometry'])
            if not source.is_valid:
                repaired = unary_union(polygon_parts(make_valid(source)))
                assert repaired.is_valid and not repaired.is_empty
                feature['geometry'] = mapping(repaired)
        Path(f'sources/history/{year}/precincts.geojson').write_text(json.dumps(data,separators=(',', ':'))+'\n')
        print(year,len(data['features']),'features prepared; no simplification, gap filling or overlap reassignment')
