"""Quantify 2024/2026 differences while separating display generalization.

Use the GIS environment from requirements-geometry.txt. Review flags are
geometric evidence, not a claim that every difference is a legal boundary edit.
"""
import json,hashlib
from collections import Counter
from pathlib import Path
import shapely
from shapely.geometry import shape
from pyproj import Transformer
project=Transformer.from_crs(4326,6514,always_xy=True).transform
paths={2024:Path('sources/history/2024/precincts.geojson'),2026:Path('sources/geometry/prepared/precincts.geojson')}
collections={y:json.loads(p.read_text()) for y,p in paths.items()}
duplicate_uks=set()
for data in collections.values():
    counts=Counter(f['properties']['ID_UK'] for f in data['features'])
    duplicate_uks.update(i for i,n in counts.items() if n>1)
def key(f):
    p=f['properties']
    return json.dumps([p['COUNTYFP20'],p['ID_UK'],p['NUMBER'] if p['ID_UK'] in duplicate_uks else ''])
features={y:{key(f):f for f in data['features']} for y,data in collections.items()}
assert all(len(features[y])==len(collections[y]['features']) for y in paths)
changes=[]
for identifier in sorted(features[2024].keys()&features[2026].keys()):
 a,b=features[2024][identifier],features[2026][identifier]
 ga,gb=[shapely.transform(shape(f['geometry']),project,interleaved=False) for f in [a,b]]
 area=ga.symmetric_difference(gb).area
 # Area outside a 100m corridor around the other shape excludes small shifts
 # due to TopoJSON quantization and the existing 10m display simplification.
 beyond=ga.difference(gb.buffer(100)).area+gb.difference(ga.buffer(100)).area
 pa,pb=a['properties'],b['properties']
 changes.append({'comparisonKey':identifier,'county':pb['COUNTY'],'number2024':pa['NUMBER'],'number2026':pb['NUMBER'],'name2024':pa['NAME'],'name2026':pb['NAME'],
                 'nameChanged':pa['NAME']!=pb['NAME'],'numberChanged':pa['NUMBER']!=pb['NUMBER'],'relativeAreaChange':abs(gb.area-ga.area)/ga.area,'symmetricDifferenceSqKm':area/1e6,'differenceBeyond100mSqKm':beyond/1e6,
                 'materialReviewFlag':beyond>10000})
additions=[{'comparisonKey':i,'county':f['properties']['COUNTY'],'number':f['properties']['NUMBER'],'name':f['properties']['NAME']} for i,f in features[2026].items() if i not in features[2024]]
removals=[{'comparisonKey':i,'county':f['properties']['COUNTY'],'name':f['properties']['NAME']} for i,f in features[2024].items() if i not in features[2026]]
report={'method':'Compare prepared WGS84 polygons by original MSL ID_UK + county FIPS, using original precinct NUMBER only to disambiguate the duplicated Richland 17/23 ID_UK in both inputs. This establishes source lineage for comparison, not unchanged boundaries, measure in EPSG:6514. Material review flags require >0.01 km² outside a 100m buffer of the other polygon; no assertion of legal boundary change from geometry alone.',
        'inputs':{str(y):{'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'features':len(features[y])} for y,p in paths.items()},
        'commonFeatures':len(changes),'added2026':additions,'removedAfter2024':removals,'nameChanges':sum(c['nameChanged'] for c in changes),'numberChanges':sum(c['numberChanged'] for c in changes),
        'materialReviewFlags':sorted([c for c in changes if c['materialReviewFlag']],key=lambda c:-c['differenceBeyond100mSqKm'])}
Path('docs/precinct-2024-2026-comparison.json').write_text(json.dumps(report,indent=2)+'\n')
print('counts',len(features[2024]),len(features[2026]),'common',len(changes),'additions',additions,'removals',removals,'name changes',report['nameChanges'],'material flags',len(report['materialReviewFlags']))
print('largest',[(c['county'],c['name2024'],c['name2026'],round(c['differenceBeyond100mSqKm'],3)) for c in report['materialReviewFlags'][:10]])
