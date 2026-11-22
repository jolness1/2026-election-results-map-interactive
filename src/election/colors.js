// Original thresholds; I/L ramps updated at editorial request. Fills use 0.6 opacity.
export const thresholds = [0.05, 0.1, 0.2, 0.3, 0.5];
export const binLabels = ["0–<5", "5–<10", "10–<20", "20–<30", "30–<50", "50+"];
export const palettes = {
  R: ["#fcbba1", "#fc9272", "#fb6a4a", "#ef3b2c", "#cb181d", "#a50f15"],
  D: ["#c6dbef", "#9ecae1", "#6baed6", "#4292c6", "#2171b5", "#08519c"],
  L: ["#fbf0cf", "#f3dfa0", "#e8c565", "#d8a627", "#ab8014", "#7b5b0a"],
  G: ["#7cc56e", "#63ac57", "#4b9441", "#327c2b", "#166515", "#004f00"],
  I: ["#e4e0f1", "#c6bee2", "#a393d0", "#6e5cb6", "#554293", "#3b2c70"],
  NP1: ["#dadaeb", "#bcbddc", "#9e9ac8", "#807dba", "#6a51a3", "#54278f"],
  NP2: ["#fdd0a2", "#fdae6b", "#fd8d3c", "#f16913", "#d94801", "#a63603"],
  Y: ["#c7e9c0", "#a1d99b", "#74c476", "#41ab5d", "#238b45", "#006d2c"],
  N: ["#fdd0a2", "#fdae6b", "#fd8d3c", "#f16913", "#d94801", "#a63603"],
};
export const states = {
  missing: "#d4d4d4",
  ineligible: "#fafafa",
  incomplete: "#d4d4d4",
  zero: "#b9c3ca",
  tie: "#444444",
  unmatched: "#d4d4d4",
  jurisdiction: "#d4d4d4",
  split: "#d4d4d4",
};
export function colorFor(result, race) {
  if (result.status !== "result")
    return states[result.status] ?? states.missing;
  const candidate = race.candidates.find((c) => c.id === result.leaderId);
  const palette = palettes[candidate?.palette];
  if (!palette) throw new Error("Missing candidate color configuration");
  return palette[thresholds.filter((t) => result.margin >= t).length];
}

// A white casing and dashed deep teal stay distinct across all candidate ramps.
export const reservationStyle = {
  color: "#075b60",
  casing: "#ffffff",
  width: 1.8,
  dash: [3, 2],
};
