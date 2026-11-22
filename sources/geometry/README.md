# Montana State Library boundaries

Original GIS service: https://gisservice.mt.gov/ArcGIS/rest/services/msdi_administrative_boundaries_map_v1/MapServer

Downloaded 22 November 2026 using `/<layer>/query?where=1%3D1&outFields=*&outSR=4326&f=geojson` for layers 10 (precincts), 8 (counties), 69 (state boundary lines), 34 (Congress), 7 (reservations). Original responses retained losslessly gzipped. Precinct service schema and MSL metadata HTML are retained. Metadata publication: May 6, 2026. Source spatial reference EPSG:6514; ArcGIS projected responses to EPSG:4326. 728 precincts, 56 counties, 7 reservations, 2 congressional districts, 4 state boundary line features; all below the service's 2,000-record limit.

Metadata: https://mslservices.mt.gov/Geographic_Information/Data/DataList/datalist_MetadataDetail.aspx?did=%7Bdbd29997-21d8-4af1-9d87-5c5134775995%7D

MSL lists access constraints “None” and makes these downloadable data available for public informational use; it disclaims legal/survey suitability and accuracy/completeness. No separate named open license was found. Attribution retained. This is the current authoritative statewide compilation, with county-supplied lineage, not a legal guarantee for every November ballot jurisdiction. No invented geometry or automatic reassignment.

Same ID_UK lineage as original notebook geometry: all 727 original IDs remain; one new ID (Lincoln, TOWN OF REXFORD 3). 35 features carry 2025/2026 LAST_UPDATE dates, including Carbon 8/9 and Lincoln changes. Those dates establish updates, not that every polygon changed. Legislative attributes can be stale (Powell suffixes, for example); report conflicts rather than treating every attribute as authoritative current eligibility.

`npm run geometry:build` validates WGS84 rings/coordinate ranges, duplicate stable identifiers and feature retention; Mapshaper constructs shared topology and simplifies at 10 meters with keep-shapes/intersection repair, retains full coordinate precision. Polygon holes and multipart geometry retained. Original detailed geometry remains the reproducible input. Preparation report records sizes/counts. Structural checks do not constitute cadastral certification.

`crosswalk-overrides.json` explicitly enumerates harmless precinct abbreviation/padding differences within county FIPS. No statewide name-only match, leading-zero stripping of IDs, fuzzy match or numeric fallback is performed. Carbon result `P 8 RED LODGE WARD 1` conflicts with MSL `P 8 RED LODGE WARD 2` and has no override. It stays unmatched pending county/editorial verification.

Final audit correction: use Douglas–Peucker at 10 meters and full coordinate precision, replacing the initial weighted/rounded approach. Preserve original geometry automatically when component/hole structure changes. Yellowstone precinct 43 is also explicitly preserved because GEOS found nested shells after simplification. All original and final polygon layers pass independent GEOS validity; maximum measured Hausdorff displacement is about 10.013 meters. `docs/geometry-spatial-audit.json` pins prepared file SHA-256 hashes; data:build refuses stale or failed audit receipts. See that report for coverage gaps already present in the official source, principally in Lake County. Do not fill the gaps with invented precincts.
