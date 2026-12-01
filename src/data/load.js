import { validateBoundaries } from "../data.js";
import { calculate } from "../election/calculations.js";
export async function fetchJSON(path) {
  if (!/^[a-zA-Z0-9/.-]+$/.test(path) || path.includes(".."))
    throw new Error("Invalid local data path.");
  const response = await fetch(new URL(`./data/${path}`, document.baseURI), {
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(
      `Could not load ${path} (HTTP ${response.status}). Please reload or contact Montana Free Press.`,
    );
  try {
    return await response.json();
  } catch {
    throw new Error(`Invalid JSON in ${path}.`);
  }
}
export function validateProvenance(data, year) {
  if (
    data?.status !== "final-canvass" ||
    String(data.year) !== String(year) ||
    data.source?.kind !== "supplied-final-canvass" ||
    !/^[a-f0-9]{64}$/.test(data.source.sha256 || "") ||
    !data.source.file?.endsWith(`${year}-general.csv`) ||
    !data.source.receivedDate ||
    !Array.isArray(data.caveats)
  )
    throw new Error("Final-canvass provenance/status is invalid.");
  return data;
}
export function validateYears(data) {
  if (
    data?.schemaVersion !== 1 ||
    !Array.isArray(data.years) ||
    !data.years.length
  )
    throw new Error("The election year index is missing or invalid.");
  const seen = new Set();
  for (const y of data.years) {
    if (
      !/^20\d{2}$/.test(y.id) ||
      seen.has(y.id) ||
      y.label !== y.id ||
      y.base !== (y.id === "2026" ? "" : `history/${y.id}/`)
    )
      throw new Error("Invalid election year metadata.");
    seen.add(y.id);
  }
  if (!seen.has(data.defaultYear) || data.defaultYear !== "2026")
    throw new Error("The default election year is unavailable.");
  return data;
}
export function validateIndex(index) {
  if (
    index?.schemaVersion !== 1 ||
    !Array.isArray(index.races) ||
    !index.races.length
  )
    throw new Error("The contest index is missing or invalid.");
  const ids = new Set();
  for (const race of index.races) {
    if (
      !race.id ||
      ids.has(race.id) ||
      !race.label ||
      (race.congressionalPartsPath != null &&
        (race.congressionalPartsPath !== "congressional-parts.geojson" ||
          race.congressionalDistrict !==
            (race.id === "us-house-west"
              ? "1"
              : race.id === "us-house-east"
                ? "2"
                : null))) ||
      race.status !== "final-canvass" ||
      (index.year != null && race.year !== index.year) ||
      !race.candidates?.length ||
      race.resultsPath !== `results/${race.id}.json` ||
      !/^[a-zA-Z0-9-]+$/.test(race.id)
    )
      throw new Error("Invalid contest metadata.");
    ids.add(race.id);
  }
  if (!index.races.some((r) => r.id === index.defaultRace && r.suitable))
    throw new Error("The default contest is unavailable.");
  return index;
}
export function validateResults(data, race, precinctIds) {
  if (
    data?.raceId !== race.id ||
    !data.records ||
    !data.counties ||
    (race.year != null && data.year !== race.year)
  )
    throw new Error(`Invalid results for ${race.label}.`);
  const candidates = new Set(race.candidates.map((c) => c.id));
  for (const [id, r] of [
    ...Object.entries(data.records),
    ...Object.entries(data.counties),
  ]) {
    if (id.length > 3 && !precinctIds.has(id))
      throw new Error("Results reference an unknown precinct.");
    const calc = calculate(r.votes);
    if (
      calc.totalCandidateVotes !== r.totalCandidateVotes ||
      r.votes.some((v) => !candidates.has(v.candidateId))
    )
      throw new Error("Invalid candidate totals.");
  }
  return data;
}
export function validateDistrictParts(parts, race, data, precinctIds) {
  validateBoundaries(parts);
  const ids = new Map();
  for (const f of parts.features) {
    const p = f.properties;
    if (
      !p ||
      !precinctIds.has(p.parentId) ||
      !["1", "2"].includes(p.district) ||
      p.year !== race.year ||
      f.id !== `${p.parentId}-cd${p.district}` ||
      p.id !== f.id ||
      ids.has(f.id)
    )
      throw new Error("Invalid congressional precinct part.");
    ids.set(f.id, f);
  }
  for (const [id, record] of Object.entries(data.records))
    if (record.districtPartId) {
      const part = ids.get(record.districtPartId);
      if (
        part?.properties.parentId !== id ||
        part.properties.district !== race.congressionalDistrict
      )
        throw new Error(
          "Results reference the wrong congressional precinct part.",
        );
    }
  return parts;
}
export function resultLoader(precinctIds, initial = null, base = "") {
  const cache = new Map();
  let partsPromise;
  async function hydrate(data, race) {
    validateResults(data, race, precinctIds);
    if (!race.congressionalPartsPath) return data;
    if (!partsPromise)
      partsPromise = fetchJSON(`${base}${race.congressionalPartsPath}`).catch(
        (e) => {
          partsPromise = null;
          throw e;
        },
      );
    let districtParts;
    try {
      districtParts = validateDistrictParts(
        await partsPromise,
        race,
        data,
        precinctIds,
      );
    } catch (e) {
      partsPromise = null;
      throw e;
    }
    return { ...data, districtParts };
  }
  const cached = (race, promise) =>
    promise
      .then((data) => hydrate(data, race))
      .catch((e) => {
        cache.delete(race.id);
        throw e;
      });
  if (initial)
    cache.set(
      initial.race.id,
      cached(initial.race, Promise.resolve(initial.data)),
    );
  return (race) => {
    if (!cache.has(race.id))
      cache.set(race.id, cached(race, fetchJSON(`${base}${race.resultsPath}`)));
    return cache.get(race.id);
  };
}
