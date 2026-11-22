export function voteCount(value) {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    value === "" ||
    (typeof value === "string" && !/^\d+$/.test(value))
  )
    throw new Error(`Invalid vote count: ${value}`);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new Error(`Invalid vote count: ${value}`);
  return n;
}

// Source metric: winner minus runner-up, divided by every candidate's votes.
export function calculate(votes) {
  if (votes == null || !votes.length)
    return { status: "missing", totalCandidateVotes: null, candidates: [] };
  const ids = new Set();
  const candidates = votes
    .map((v) => {
      if (!v.candidateId || ids.has(v.candidateId))
        throw new Error("Duplicate or empty candidate identifier");
      ids.add(v.candidateId);
      return { ...v, votes: voteCount(v.votes) };
    })
    .sort(
      (a, b) =>
        b.votes - a.votes || a.candidateId.localeCompare(b.candidateId, "en"),
    );
  const totalCandidateVotes = candidates.reduce((s, v) => s + v.votes, 0);
  if (!Number.isSafeInteger(totalCandidateVotes))
    throw new Error("Vote total exceeds safe integer range");
  if (!totalCandidateVotes)
    return {
      status: "zero",
      totalCandidateVotes,
      candidates: candidates.map((c) => ({ ...c, share: null })),
    };
  const marginVotes = candidates[0].votes - (candidates[1]?.votes ?? 0);
  return {
    status: marginVotes === 0 ? "tie" : "result",
    totalCandidateVotes,
    marginVotes,
    margin: marginVotes / totalCandidateVotes,
    leaderId: marginVotes ? candidates[0].candidateId : null,
    candidates: candidates.map((c) => ({
      ...c,
      share: c.votes / totalCandidateVotes,
    })),
  };
}

// Sum independent county totals, including precincts that could not be mapped.
export function aggregateVotes(records) {
  const totals = new Map();
  for (const record of records)
    for (const vote of record.votes) {
      totals.set(
        vote.candidateId,
        (totals.get(vote.candidateId) || 0) + voteCount(vote.votes),
      );
    }
  return calculate(
    [...totals].map(([candidateId, votes]) => ({ candidateId, votes })),
  );
}
