// Gate for Flo-authored reading traces. This is deliberately stricter than
// the human annotation path: no proof, no persisted AI mark.
function qualifyFloTrace(body = {}) {
  const quote = String(body.quote || "").trim();
  const proof = body.traceProof;
  if (!quote) return { ok: false, reason: "quote_required" };
  if (!proof || typeof proof !== "object") return { ok: false, reason: "trace_proof_required" };
  if (!String(proof.source || "").trim()) return { ok: false, reason: "trace_source_required" };
  if (!String(proof.reason || "").trim()) return { ok: false, reason: "trace_reason_required" };
  const confidence = Number(proof.confidence);
  if (!Number.isFinite(confidence) || confidence < 0.6 || confidence > 1) return { ok: false, reason: "trace_confidence_invalid" };
  return { ok: true, proof: { source: String(proof.source).slice(0, 160), reason: String(proof.reason).slice(0, 600), confidence } };
}

module.exports = { qualifyFloTrace };
