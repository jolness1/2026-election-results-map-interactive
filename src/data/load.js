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
export function resultLoader(precinctIds, initial = null, base = "") {
  const cache = new Map();
  if (initial)
    cache.set(
      initial.race.id,
      Promise.resolve(validateResults(initial.data, initial.race, precinctIds)),
    );
  return (race) => {
    if (!cache.has(race.id))
      cache.set(
        race.id,
        fetchJSON(`${base}${race.resultsPath}`)
          .then((d) => validateResults(d, race, precinctIds))
          .catch((e) => {
            cache.delete(race.id);
            throw e;
          }),
      );
    return cache.get(race.id);
  };
}
