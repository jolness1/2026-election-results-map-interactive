import { createHash } from "node:crypto";
import { voteCount } from "../src/election/calculations.js";
export const canonical = (value) =>
  String(value)
    .trim()
    .toUpperCase()
    .replaceAll("&", "AND")
    .replace(/\s+/g, " ");
export function precinctId(fips, number) {
  if (
    typeof fips !== "string" ||
    !/^\d{3}$/.test(fips) ||
    typeof number !== "string" ||
    !number.trim()
  )
    throw new Error(
      "County FIPS and original precinct identifier must be strings",
    );
  return `30${fips}-${number}`;
}
export const candidateId = (name, party) =>
  createHash("sha256").update(`${name}\0${party}`).digest("hex").slice(0, 16);
export function parseCSV(text) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (!field || quoted) quoted = !quoted;
      else throw new Error("Malformed CSV quote");
    } else if (c === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (quoted) throw new Error("Unclosed CSV quote");
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const headers = rows.shift();
  if (!headers || new Set(headers).size !== headers.length)
    throw new Error("Invalid CSV header");
  return rows.map((row) => {
    if (row.length !== headers.length)
      throw new Error("CSV field count mismatch");
    return Object.fromEntries(headers.map((h, i) => [h, row[i]]));
  });
}
export function validateRows(rows, precinct = true) {
  const seen = new Set();
  for (const r of rows) {
    for (const key of [
      "election",
      "type",
      "race",
      "county",
      "candidate",
      ...(precinct ? ["precinct", "key"] : []),
    ])
      if (typeof r[key] !== "string" || !r[key].trim())
        throw new Error(`Empty essential field: ${key}`);
    if (r.election !== "2026-gen")
      throw new Error(`Wrong election ${r.election}`);
    r.votes = voteCount(r.votes);
    const key = JSON.stringify([
      r.race,
      canonical(r.county),
      precinct ? r.precinct : "",
      r.candidate,
      r.party,
    ]);
    if (seen.has(key))
      throw new Error(`Duplicate candidate/contest/geography: ${key}`);
    seen.add(key);
  }
  return rows;
}
export function validateGeometry(data, polygonsOnly = true) {
  if (data?.type !== "FeatureCollection" || !data.features?.length)
    throw new Error("Empty or malformed geometry");
  for (const f of data.features) {
    const g = f.geometry;
    const polygons =
      g?.type === "Polygon"
        ? [g.coordinates]
        : g?.type === "MultiPolygon"
          ? g.coordinates
          : null;
    const lines =
      !polygonsOnly && g?.type === "LineString"
        ? [g.coordinates]
        : !polygonsOnly && g?.type === "MultiLineString"
          ? g.coordinates
          : null;
    if (!(polygons || lines)?.length)
      throw new Error("Invalid geographic type");
    for (const ring of polygons ? polygons.flat(1) : lines) {
      if (ring.length < (polygons ? 4 : 2)) throw new Error("Short ring/line");
      for (const xy of ring)
        if (
          !Array.isArray(xy) ||
          !Number.isFinite(xy[0]) ||
          !Number.isFinite(xy[1]) ||
          xy[0] < -117 ||
          xy[0] > -103 ||
          xy[1] < 44 ||
          xy[1] > 50
        )
          throw new Error("Invalid Montana WGS84 coordinate");
      if (
        polygons &&
        (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1])
      )
        throw new Error("Open polygon ring");
    }
  }
  return data;
}
export function reconcile(rows, countyRows, raceId) {
  const sums = new Map();
  for (const r of rows.filter((r) => r.race === raceId)) {
    const key = JSON.stringify([canonical(r.county), r.candidate, r.party]);
    sums.set(key, (sums.get(key) || 0) + r.votes);
  }
  const reports = [];
  for (const r of countyRows.filter((r) => r.race === raceId)) {
    const key = JSON.stringify([canonical(r.county), r.candidate, r.party]);
    reports.push({
      county: r.county,
      candidate: r.candidate,
      party: r.party,
      expected: r.votes,
      actual: sums.get(key) ?? null,
      difference: (sums.get(key) ?? 0) - r.votes,
    });
    sums.delete(key);
  }
  for (const [key, actual] of sums) {
    const [county, candidate, party] = JSON.parse(key);
    reports.push({
      county,
      candidate,
      party,
      expected: null,
      actual,
      difference: null,
    });
  }
  return reports;
}
