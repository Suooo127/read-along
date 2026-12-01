const CACHE_MS = 45 * 1000;
const TIMEOUT_MS = 900;

let cached = { at: 0, value: null };
let lastPresence = { at: 0, key: "" };

function baseUrl() {
  return String(process.env.MAIN_CHAT_URL || "").replace(/\/+$/, "");
}

function headers() {
  const key = String(process.env.MAIN_CHAT_SYNC_KEY || "").trim();
  return {
    Accept: "application/json",
    ...(key ? { Authorization: `Bearer ${key}` } : {})
  };
}

function normalize(payload) {
  if (!payload || payload.schemaVersion !== "reading-companion-context/v1" || payload.readOnly !== true) {
    return { available: false, reason: "invalid_contract", intent: null, recentEvents: [], activeReading: null, recentReading: null };
  }
  const intent = String(payload.intent?.text || "").trim().slice(0, 800);
  const recentEvents = Array.isArray(payload.recentEvents)
    ? payload.recentEvents.slice(0, 3).map(event => ({
        type: String(event.type || "").slice(0, 80),
        content: String(event.content || "").slice(0, 1400),
        bookTitle: String(event.bookTitle || "").slice(0, 240),
        chapterTitle: String(event.chapterTitle || "").slice(0, 240),
        occurredAt: String(event.occurredAt || "").slice(0, 80)
      })).filter(event => event.content)
    : [];
  const normalizeReading = (reading) => reading && typeof reading === "object" ? {
    status: String(reading.status || "").slice(0, 32),
    bookId: String(reading.bookId || "").slice(0, 180) || null,
    bookTitle: String(reading.bookTitle || "").slice(0, 240) || null,
    chapter: reading.chapter != null && reading.chapter !== "" && Number.isFinite(Number(reading.chapter)) ? Number(reading.chapter) : null,
    chapterTitle: String(reading.chapterTitle || "").slice(0, 240) || null,
    page: reading.page != null && reading.page !== "" && Number.isFinite(Number(reading.page)) ? Number(reading.page) : null,
    excerpt: String(reading.excerpt || "").slice(0, 520) || null,
    dialogue: String(reading.dialogue || "").slice(0, 1800) || null,
    updatedAt: String(reading.updatedAt || "").slice(0, 80) || null,
    expiresAt: String(reading.expiresAt || "").slice(0, 80) || null
  } : null;
  const activeReading = normalizeReading(payload.activeReading);
  const recentReading = normalizeReading(payload.recentReading);
  return { available: Boolean(intent || recentEvents.length || activeReading || recentReading), intent: intent || null, recentEvents, activeReading, recentReading, readOnly: true };
}

async function fetchCompanionContext({ force = false, fetchImpl = globalThis.fetch } = {}) {
  const url = baseUrl();
  if (!url) return { available: false, reason: "main_chat_not_configured", intent: null, recentEvents: [], activeReading: null, recentReading: null };
  if (!force && cached.value && Date.now() - cached.at < CACHE_MS) return cached.value;
  if (typeof fetchImpl !== "function") return { available: false, reason: "fetch_unavailable", intent: null, recentEvents: [], activeReading: null, recentReading: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${url}/v1/companion/reading-context`, { signal: controller.signal, headers: headers() });
    if (!response.ok) return { available: false, reason: `http_${response.status}`, intent: null, recentEvents: [], activeReading: null, recentReading: null };
    const value = normalize(await response.json());
    cached = { at: Date.now(), value };
    return value;
  } catch (error) {
    return { available: false, reason: error.name === "AbortError" ? "timeout" : "unavailable", intent: null, recentEvents: [], activeReading: null, recentReading: null };
  } finally {
    clearTimeout(timer);
  }
}

async function publishReadingPresence(input = {}, { fetchImpl = globalThis.fetch } = {}) {
  const url = baseUrl();
  if (!url || typeof fetchImpl !== "function") return { accepted: false, reason: !url ? "main_chat_not_configured" : "fetch_unavailable" };
  const status = String(input.status || "reading");
  const key = [status, input.bookId, input.chapter, input.page, input.dialogue || ""].join("|").slice(0, 2400);
  const now = Date.now();
  // Page heartbeats occur often. Always send state transitions, otherwise
  // only refresh the lease every 45 seconds or when the location changes.
  if (status !== "open" && status !== "close" && key === lastPresence.key && now - lastPresence.at < CACHE_MS) return { accepted: true, throttled: true };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${url}/v1/companion/reading-presence`, {
      method: "POST",
      signal: controller.signal,
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok) lastPresence = { at: now, key };
    return response.ok ? { accepted: true, presence: body } : { accepted: false, reason: body.error || `http_${response.status}` };
  } catch (error) {
    return { accepted: false, reason: error.name === "AbortError" ? "timeout" : "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

async function requestReadingHandoff(input = {}, { fetchImpl = globalThis.fetch } = {}) {
  const url = baseUrl();
  if (!url || typeof fetchImpl !== "function") return { accepted: false, reason: !url ? "main_chat_not_configured" : "fetch_unavailable" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetchImpl(`${url}/v1/companion/reading-handoff`, {
      method: "POST",
      signal: controller.signal,
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({
        bookId: String(input.bookId || "").slice(0, 180),
        bookTitle: String(input.bookTitle || "").slice(0, 240)
      })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { accepted: false, reason: body.error || `http_${response.status}` };
    const value = normalize(body.context);
    cached = { at: Date.now(), value };
    return { accepted: true, relevant: body.relevant === true, handoff: String(body.handoff || "") || null, context: value };
  } catch (error) {
    return { accepted: false, reason: error.name === "AbortError" ? "timeout" : "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

async function publishReadingEvent(input = {}, { fetchImpl = globalThis.fetch } = {}) {
  const url = baseUrl();
  if (!url || typeof fetchImpl !== "function") return { accepted: false, reason: !url ? "main_chat_not_configured" : "fetch_unavailable" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${url}/v1/companion/reading-events`, {
      method: "POST",
      signal: controller.signal,
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    const body = await response.json().catch(() => ({}));
    return response.ok ? { accepted: true, event: body.event || null } : { accepted: false, reason: body.error || `http_${response.status}` };
  } catch (error) {
    return { accepted: false, reason: error.name === "AbortError" ? "timeout" : "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

function resetCompanionContextCache() { cached = { at: 0, value: null }; }

module.exports = { fetchCompanionContext, publishReadingEvent, publishReadingPresence, requestReadingHandoff, resetCompanionContextCache, normalize };
