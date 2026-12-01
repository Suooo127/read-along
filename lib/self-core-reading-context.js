/**
 * Convert the portable Self Core contract into a small, read-only background
 * object suitable for project prompts. Candidate experiences are deliberately
 * not accepted here; only the reviewed context endpoint belongs in this path.
 */
function buildSelfCoreReadingContext(value = {}) {
  if (value.available !== true || typeof value.promptBlock !== "string" || !value.promptBlock.trim()) {
    return { available: false, authority: "self-core-read-only", revisionId: null };
  }
  return {
    available: true,
    authority: "self-core-read-only",
    revisionId: value.revisionId || null,
    profile: value.profile || "brief",
    mayBeRevised: true,
    promptBlock: value.promptBlock.trim().slice(0, 12000),
    reviewSnapshot: value.reviewSnapshot && value.reviewSnapshot.readOnly === true
      ? {
          reviewId: value.reviewSnapshot.reviewId || null,
          createdAt: value.reviewSnapshot.createdAt || null,
          decision: String(value.reviewSnapshot.decision || "DEFER").toUpperCase(),
          rationale: String(value.reviewSnapshot.rationale || "").slice(0, 700),
          candidateUnderstanding: value.reviewSnapshot.candidateUnderstanding
            ? String(value.reviewSnapshot.candidateUnderstanding).slice(0, 1200)
            : null,
          uncertainty: Array.isArray(value.reviewSnapshot.uncertainty)
            ? value.reviewSnapshot.uncertainty.slice(0, 3).map(String)
            : [],
          evidenceRefs: Array.isArray(value.reviewSnapshot.evidenceRefs)
            ? value.reviewSnapshot.evidenceRefs.slice(0, 8).map(String)
            : [],
          readOnly: true,
          isInstruction: false,
          status: "reviewed_unpromoted"
        }
      : null
  };
}

module.exports = { buildSelfCoreReadingContext };
