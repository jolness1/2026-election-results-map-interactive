"""Clip verified split precincts to the adopted 2022–2030 congressional map.

Optional GIS preparation only. Routine Node data builds use committed outputs
and verify their input/output hashes. Never divide or redistribute vote counts.
"""
import gzip
import hashlib
import json
from pathlib import Path
import shapely
from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from pyproj import Transformer

sha = lambda data: hashlib.sha256(data).hexdigest()
project = Transformer.from_crs(4326, 6514, always_xy=True).transform

def projected(g): return shapely.transform(g,project,interleaved=False)
def polygons(g):
    if g.geom_type == 'Polygon': return [g]
    return [p for child in g.geoms for p in polygons(child)] if hasattr(g,'geoms') else []

source_path=Path('sources/geometry/districts-original.geojson.gz')
district_bytes=gzip.decompress(source_path.read_bytes())
districts=json.loads(district_bytes)['features']
assert sorted(f['properties']['DistrictNumber'] for f in districts)==['1','2']
assert all(f['properties']['Notes']=='Adopted November 12, 2021' for f in districts)
report={'engine':f'Shapely {shapely.__version__}', 'method':'Intersection of prepared election-year precinct polygons with unsimplified adopted congressional polygons in WGS84; area audit in EPSG:6514. No area-based vote allocation.',
        'districtSource':str(source_path),'districtSha256':sha(district_bytes),'adopted':'2021-11-12','electionYears':[2022,2024,2026],
        'authority':'https://mtredistricting.gov/congressional-maps/',
        'metadata':'https://mslservices.mt.gov/geographic_information/data/datalist/datalist_Details.aspx?did=%7B5ea8a756-ac11-46a5-88a4-f9e451ff418e%7D',
        'years':[]}
for year in [2022,2024,2026]:
    path=Path('sources/geometry/prepared/precincts.geojson' if year==2026 else f'sources/history/{year}/precincts.geojson')
    data=path.read_bytes()
    # Explicitly reviewed county + original precinct number, never statewide name.
    candidates=[f for f in json.loads(data)['features'] if f['properties']['COUNTYFP20']=='073' and f['properties']['NUMBER']=='000035']
    assert len(candidates)==1
    original=candidates[0];precinct=shape(original['geometry']);assert precinct.is_valid
    parent=('' if year==2026 else f'{year}-')+'30073-000035'
    features=[];pieces=[];metrics=[]
    for d in districts:
        district=shape(d['geometry']);assert district.is_valid
        clipped=unary_union(polygons(precinct.intersection(district)))
        assert clipped.is_valid and not clipped.is_empty and clipped.area>0
        number=d['properties']['DistrictNumber'];part_id=f'{parent}-cd{number}'
        features.append({'type':'Feature','id':part_id,'properties':{'id':part_id,'parentId':parent,'district':number,'year':year},'geometry':mapping(clipped)})
        pieces.append(clipped)
        outside_precinct=projected(clipped.difference(precinct)).area
        outside_district=projected(clipped.difference(district)).area
        assert outside_precinct<0.01 and outside_district<0.01
        metrics.append({'district':number,'partId':part_id,'areaSqKm':projected(clipped).area/1e6,'outsidePrecinctSqMeters':outside_precinct,'outsideDistrictSqMeters':outside_district,'pointOnSurface':list(clipped.representative_point().coords)[0]})
    overlap=projected(pieces[0].intersection(pieces[1])).area
    uncovered=projected(precinct.difference(unary_union(pieces))).area
    assert overlap<0.01 and uncovered<0.01,(year,overlap,uncovered)
    output_path=Path(f'sources/geometry/prepared/congressional-parts-{year}.geojson')
    output=(json.dumps({'type':'FeatureCollection','features':features},separators=(',',':'))+'\n').encode();output_path.write_bytes(output)
    report['years'].append({'year':year,'precinctSource':str(path),'precinctSha256':sha(data),'parentId':parent,'sourceName':original['properties']['NAME'],
                            'output':str(output_path),'outputSha256':sha(output),'overlapSqMeters':overlap,'uncoveredSqMeters':uncovered,'parts':metrics})
    print(year,[(m['district'],round(m['areaSqKm'],3)) for m in metrics], 'overlap',overlap,'uncovered',uncovered)
report['scriptSha256']=sha(Path(__file__).read_bytes());report['passed']=True
Path('sources/geometry/congressional-parts-audit.json').write_text(json.dumps(report,indent=2)+'\n')
