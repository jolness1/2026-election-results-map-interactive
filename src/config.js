// Newsroom configuration. Source-derived race labels/colors live in sources/election/editorial.json.
export const config = {
  title: "How Montana voted in 2026",
  // Set false to remove the optional historical comparison from publication.
  enableYearComparison: true,
  instructions:
    "Select a county, or zoom in to select a precinct. Keyboard: use arrow keys to pan, +/− to zoom and Enter to select the map center.",
  bounds: [
    [-116.2, 44.1],
    [-103.8, 49.2],
  ],
  basemap: "mapbox://styles/mapbox/light-v11",
  sourceURL: "https://sosmt.gov/elections/results/",
};
