// Newsroom configuration. Source-derived race labels/colors live in sources/election/editorial.json.
export const config = {
  title: "How Montana voted in 2026",
  // Set false to remove the optional historical comparison from publication.
  enableYearComparison: true,
  instructions:
    "",
  bounds: [
    [-116.2, 44.1],
    [-103.8, 49.2],
  ],
  basemap: "mapbox://styles/mapbox/light-v11",
  sourceURL: "https://sosmt.gov/elections/results/",
};
