const { buildSelfCoreReadingContext } = require("./self-core-reading-context");
const { buildProjectExperience } = require("./project-self-core-adapter");
const CACHE_MS = 5 * 60 * 1000;

let contextCache = new Map();
let pendingContextRequests = new Map();

function baseUrl() {
  return String(process.env.SELF_CORE_URL || "").replace(/\/+$/, "");
}

function profileForMessage(message = "") {
  const text = String(message || "");
  return /我是谁|你是谁|自己|自我|人格|成长|变化|主动|主体性|who am i|identity|growth/i.test(text)
    ? "standard"
    : "brief";
}

function isSafeContext(payload) {
  return Boolean(
    payload &&
    payload.schemaVersion === "self-core-context/v1" &&
    payload.readOnly === true &&
    payload.semantics?.isInstruction === false &&
    typeof payload.promptBlock === "string" &&
    payload.promptBlock.length > 0
  );
}

async function fetchSelfCoreContext({ profile = "brief", fetchImpl = globalThis.fetch } = {}) {
  if (!baseUrl()) return { available: false, reason: "not_configured" };
  const cached = contextCache.get(profile);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  if (pendingContextRequests.has(profile)) return pendingContextRequests.get(profile);
  if (typeof fetchImpl !== "function") return { available: false, reason: "fetch_unavailable" };

  const request = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const response = await fetchImpl(`${baseUrl()}/v1/self-context?profile=${encodeURIComponent(profile)}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) return { available: false, reason: `http_${response.status}` };
      const payload = await response.json();
      if (!isSafeContext(payload)) return { available: false, reason: "invalid_context_contract" };
      const value = buildSelfCoreReadingContext({
        available: true,
        profile,
        revisionId: payload.revisionId || null,
        promptBlock: payload.promptBlock,
        reviewSnapshot: payload.reviewSnapshot
      });
      value.semantics = payload.semantics;
      contextCache.set(profile, { at: Date.now(), value });
      return value;
    } catch (error) {
      return { available: false, reason: error.name === "AbortError" ? "timeout" : "unavailable" };
    } finally {
      clearTimeout(timer);
      pendingContextRequests.delete(profile);
    }
  })();
  pendingContextRequests.set(profile, request);
  return request;
}

// Heartbeats must never wait on a network request. They can use the most
// recently reviewed snapshot while a later background refresh is in flight.
function peekSelfCoreContext(profile = "brief") {
  const cached = contextCache.get(profile);
  return cached?.value || { available: false, reason: "no_cached_context" };
}

async function appendSelfCoreExperience(input, { fetchImpl = globalThis.fetch } = {}) {
  if (!baseUrl()) return { accepted: false, reason: "not_configured" };
  if (typeof fetchImpl !== "function") return { accepted: false, reason: "fetch_unavailable" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const response = await fetchImpl(`${baseUrl()}/v1/experiences`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(input)
    });
    const body = await response.json().catch(() => ({}));
    return response.ok
      ? { accepted: true, created: body.created === true, event: body.event || null }
      : { accepted: false, reason: body.error || `http_${response.status}` };
  } catch (error) {
    return { accepted: false, reason: error.name === "AbortError" ? "timeout" : "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

function buildQualifiedMuseExperience(session = {}, museText = "") {
  const content = String(museText || "").trim();
  const anchor = session.anchor && typeof session.anchor === "object" ? session.anchor : null;
  if (!session.book || !Number.isInteger(Number(session.chapter)) || !Number.isInteger(Number(anchor?.page)) || String(anchor?.exact || "").trim().length < 20 || content.length < 60) {
    return { accepted: false, reason: "muse_not_qualified" };
  }
  const eventId = String(session.id || "").trim();
  if (!eventId) return { accepted: false, reason: "muse_missing_id" };
  return buildProjectExperience({
    project: "read-along",
    sourceType: "qualified-muse-session",
    eventId,
    occurredAt: session.endedAt || session.createdAt || new Date().toISOString(),
    perspective: "shared",
    epistemic: "shared_record",
    content: `我们在共读《${session.book}》第${session.chapter}章第${anchor.page}页的这次讨论：\n${content.slice(0, 6000)}`,
    context: "qualified_muse_session",
    relatedTo: `reading:${session.book}:session:${eventId}`,
    ref: `reading:${session.book}`
  });
}

function resetSelfCoreContextCache() {
  contextCache = new Map();
  pendingContextRequests = new Map();
}

module.exports = {
  fetchSelfCoreContext,
  appendSelfCoreExperience,
  buildQualifiedMuseExperience,
  profileForMessage,
  peekSelfCoreContext,
  resetSelfCoreContextCache,
  isSafeContext
};
