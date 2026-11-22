// Shared runtime geographic checks, adapted from the inherited boundary validator.
export function validateBoundaries(data, allowLines = false) {
  if (
    data?.type !== "FeatureCollection" ||
    !Array.isArray(data.features) ||
    !data.features.length
  )
    throw new Error("Boundary data is empty or malformed.");
  for (const feature of data.features) {
    const g = feature.geometry;
    const polygons =
      g?.type === "Polygon"
        ? [g.coordinates]
        : g?.type === "MultiPolygon"
          ? g.coordinates
          : null;
    const lines =
      allowLines && g?.type === "LineString"
        ? [g.coordinates]
        : allowLines && g?.type === "MultiLineString"
          ? g.coordinates
          : null;
    if (!(polygons || lines)?.length)
      throw new Error("Boundary geometry has an invalid type.");
    for (const ring of polygons ? polygons.flat(1) : lines) {
      if (
        !Array.isArray(ring) ||
        ring.length < (polygons ? 4 : 2) ||
        ring.some(
          (x) =>
            !Array.isArray(x) ||
            !Number.isFinite(x[0]) ||
            !Number.isFinite(x[1]) ||
            Math.abs(x[0]) > 180 ||
            Math.abs(x[1]) > 90,
        )
      )
        throw new Error("Invalid boundary coordinates.");
      if (
        polygons &&
        (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1])
      )
        throw new Error("Boundary ring is not closed.");
    }
  }
  return data;
}
export function validatePrecincts(data) {
  validateBoundaries(data);
  const ids = new Set();
  for (const f of data.features) {
    if (
      typeof f.id !== "string" ||
      !f.id.trim() ||
      ids.has(f.id) ||
      !f.properties?.county ||
      !f.properties?.name
    )
      throw new Error("Precinct identifiers or labels are invalid.");
    ids.add(f.id);
  }
  return data;
}
