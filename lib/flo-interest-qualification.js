// A reading dwell can make a moment worth considering, but it is never proof
// that Flo has an independent reading impulse. Only a bounded, anchored model
// result may promote it to an invitation candidate.
function qualifyFloInterest(candidate = {}, currentEvent = {}) {
  if (!candidate || typeof candidate !== "object") return { ok: false, reason: "interest_missing" };
  if (candidate.kind !== "reading_interest") return { ok: false, reason: "interest_kind_invalid" };
  if (!String(candidate.source || "").trim()) return { ok: false, reason: "interest_source_missing" };
  if (!String(candidate.reason || "").trim()) return { ok: false, reason: "interest_reason_missing" };
  const confidence = Number(candidate.confidence);
  if (!Number.isFinite(confidence) || confidence < 0.7 || confidence > 1) {
    return { ok: false, reason: "interest_confidence_invalid" };
  }
  const anchor = candidate.anchor || {};
  if (!anchor.book || Number(anchor.chapter) !== Number(currentEvent.chapter) || Number(anchor.page) !== Number(currentEvent.page)) {
    return { ok: false, reason: "interest_anchor_mismatch" };
  }
  return {
    ok: true,
    proof: {
      source: String(candidate.source).slice(0, 160),
      reason: String(candidate.reason).slice(0, 600),
      confidence,
      anchor: { book: String(anchor.book), chapter: Number(anchor.chapter), page: Number(anchor.page) }
    }
  };
}

module.exports = { qualifyFloInterest };
