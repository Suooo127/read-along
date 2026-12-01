const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/**
 * 共读 Memory V1 的本地边界。
 *
 * 这里保存的是“阅读中发生过什么”的可追溯事件，不是 Flo 的人格，
 * 也不是 Self Core 的自我结论。所有修正都追加新事件，不覆盖原事件。
 */
const SCHEMA_VERSION = "read-along-memory/v1";
const EVENT_TYPES = new Set([
  "reading_trace",
  "muse",
  "relationship_evidence",
  "correction"
]);
const PERSPECTIVES = new Set(["user", "flo", "shared", "system"]);
const LAYERS = new Set(["trace", "reading", "relationship"]);

function clean(value, max = 12000) {
  return String(value ?? "").trim().slice(0, max);
}

function iso(value, field) {
  const text = clean(value, 80);
  const date = new Date(text);
  if (!text || Number.isNaN(date.getTime())) {
    throw new Error(`reading_memory_invalid_${field}`);
  }
  return date.toISOString();
}

function normalizeAnchor(anchor) {
  if (!anchor || typeof anchor !== "object") return null;
  const result = {
    bookId: clean(anchor.bookId, 200),
    chapter: anchor.chapter == null ? null : Number(anchor.chapter),
    start: anchor.start || null,
    end: anchor.end || null,
    exact: clean(anchor.exact, 4000),
    prefix: clean(anchor.prefix, 300),
    suffix: clean(anchor.suffix, 300)
  };
  if (!result.bookId) throw new Error("reading_memory_anchor_bookId_required");
  if (result.chapter != null && !Number.isInteger(result.chapter)) {
    throw new Error("reading_memory_invalid_anchor_chapter");
  }
  return result;
}

function normalizeSource(source) {
  const result = {
    project: clean(source?.project, 120),
    type: clean(source?.type, 100),
    eventId: clean(source?.eventId, 200),
    ref: clean(source?.ref, 500)
  };
  if (!result.project || !result.type || !result.eventId) {
    throw new Error("reading_memory_source_required");
  }
  return result;
}

function createReadingMemoryEvent(input = {}) {
  const eventType = clean(input.eventType, 40);
  const perspective = clean(input.perspective, 40);
  const layer = clean(input.layer, 40);
  const content = clean(input.content);
  if (!EVENT_TYPES.has(eventType)) throw new Error("reading_memory_invalid_eventType");
  if (!PERSPECTIVES.has(perspective)) throw new Error("reading_memory_invalid_perspective");
  if (!LAYERS.has(layer)) throw new Error("reading_memory_invalid_layer");
  if (!content) throw new Error("reading_memory_content_required");
  if (eventType === "muse" && layer !== "reading") {
    throw new Error("reading_memory_muse_must_be_reading_layer");
  }
  if (eventType === "relationship_evidence" && layer !== "relationship") {
    throw new Error("reading_memory_relationship_layer_required");
  }
  if (eventType === "correction" && !clean(input.supersedes, 240)) {
    throw new Error("reading_memory_correction_target_required");
  }
  const source = normalizeSource(input.source);
  const anchor = normalizeAnchor(input.anchor);
  if (["reading_trace", "muse"].includes(eventType) && !anchor) {
    throw new Error("reading_memory_reading_anchor_required");
  }
  const occurredAt = iso(input.occurredAt, "occurredAt");
  return {
    id: clean(input.id, 200) || `reading-memory-${crypto.randomUUID()}`,
    schemaVersion: SCHEMA_VERSION,
    eventType,
    layer,
    perspective,
    content,
    occurredAt,
    recordedAt: new Date().toISOString(),
    anchor,
    relatedTo: clean(input.relatedTo, 240) || null,
    supersedes: clean(input.supersedes, 240) || null,
    source
  };
}

function ensureFile(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, "", "utf8");
}

function readReadingMemoryEvents({ filePath } = {}) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  return fs.readFileSync(filePath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function appendReadingMemoryEvent(input, { filePath } = {}) {
  if (!filePath) throw new Error("reading_memory_file_required");
  const event = createReadingMemoryEvent(input);
  ensureFile(filePath);
  const existing = readReadingMemoryEvents({ filePath });
  const duplicate = existing.find((item) =>
    item.source?.project === event.source.project &&
    item.source?.type === event.source.type &&
    item.source?.eventId === event.source.eventId
  );
  if (duplicate) return { created: false, event: duplicate };
  fs.appendFileSync(filePath, `${JSON.stringify(event)}\n`, "utf8");
  return { created: true, event };
}

module.exports = {
  SCHEMA_VERSION,
  createReadingMemoryEvent,
  appendReadingMemoryEvent,
  readReadingMemoryEvents
};
