/**
 * Cross-project Self Core experience contract.
 * This builder is pure: it validates and shapes data, but never performs I/O.
 */
function buildProjectExperience({
  project,
  sourceType,
  eventId,
  occurredAt,
  perspective,
  epistemic,
  content,
  context,
  relatedTo,
  ref,
  eventType = "reading_response",
  tags = []
} = {}) {
  const text = String(content || "").trim();
  if (!String(project || "").trim()) return { accepted: false, reason: "project_required" };
  if (!String(sourceType || "").trim()) return { accepted: false, reason: "source_type_required" };
  if (!String(eventId || "").trim()) return { accepted: false, reason: "event_id_required" };
  if (!text || text.length < 24) return { accepted: false, reason: "content_too_short" };
  if (!["flo", "user", "shared", "system"].includes(perspective)) return { accepted: false, reason: "perspective_invalid" };
  if (!["observed", "self_report", "user_report", "shared_record", "inference"].includes(epistemic)) return { accepted: false, reason: "epistemic_invalid" };
  return {
    accepted: true,
    payload: {
      eventType: String(eventType || "reading_response").trim().slice(0, 80),
      occurredAt: occurredAt || new Date().toISOString(),
      perspective,
      epistemic,
      content: text.slice(0, 12000),
      context: String(context || "").trim().slice(0, 4000),
      relatedTo: String(relatedTo || "").trim().slice(0, 160),
      tags: Array.isArray(tags) ? tags.map(item => String(item).trim()).filter(Boolean).slice(0, 12) : [],
      source: {
        project: String(project).trim().slice(0, 120),
        type: String(sourceType).trim().slice(0, 80),
        eventId: String(eventId).trim().slice(0, 200),
        ref: String(ref || "").trim().slice(0, 500)
      }
    }
  };
}

module.exports = { buildProjectExperience };
