// Newsroom configuration. Source-derived race labels/colors live in sources/election/editorial.json.
export const config = {
  title: "How Montana voted in 2026",
  subtitle:
    "General election results, county by county and precinct by precinct",
  instructions:
    "Zoom in to explore small urban precincts. Tap a precinct for results, or choose a county and precinct below.",
  bounds: [
    [-116.2, 44.1],
    [-103.8, 49.2],
  ],
  basemap: "mapbox://styles/mapbox/light-v11",
  sourceURL: "https://sosmt.gov/elections/results/",
};
