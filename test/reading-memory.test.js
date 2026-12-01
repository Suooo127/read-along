const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const {
  SCHEMA_VERSION,
  createReadingMemoryEvent,
  appendReadingMemoryEvent,
  readReadingMemoryEvents
} = require("../lib/reading-memory");

function input(overrides = {}) {
  return {
    eventType: "reading_trace",
    layer: "trace",
    perspective: "user",
    occurredAt: "2026-09-12T01:00:00.000Z",
    content: "用户在这段文字上停下来并留下了阅读痕迹。",
    anchor: {
      bookId: "simboska",
      chapter: 2,
      start: { seq: 10, offset: 2 },
      end: { seq: 11, offset: 8 },
      exact: "跨行的原文选区",
      prefix: "前文",
      suffix: "后文"
    },
    source: {
      project: "read-along",
      type: "user-annotation",
      eventId: "anno-1",
      ref: "reading:simboska"
    },
    ...overrides
  };
}

test("reading memory keeps an anchored trace separate from Self Core", () => {
  const event = createReadingMemoryEvent(input());
  assert.equal(event.schemaVersion, SCHEMA_VERSION);
  assert.equal(event.layer, "trace");
  assert.equal(event.anchor.start.seq, 10);
  assert.equal(event.anchor.end.seq, 11);
  assert.equal(event.source.project, "read-along");
});

test("Muse and relationship evidence have explicit layer boundaries", () => {
  const muse = createReadingMemoryEvent(input({
    eventType: "muse",
    layer: "reading",
    perspective: "flo",
    content: "我在这句话上停了一下，想和你一起继续读下去。"
  }));
  assert.equal(muse.eventType, "muse");
  assert.throws(() => createReadingMemoryEvent(input({
    eventType: "relationship_evidence",
    layer: "reading"
  })), /relationship_layer_required/);
});

test("events are append-only and idempotent by source event", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "read-along-memory-"));
  const filePath = path.join(dir, "events.jsonl");
  const first = appendReadingMemoryEvent(input(), { filePath });
  const second = appendReadingMemoryEvent(input({ content: "同一来源不应重复写入。" }), { filePath });
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(readReadingMemoryEvents({ filePath }).length, 1);
});

test("corrections append a linked event instead of overwriting evidence", () => {
  const event = createReadingMemoryEvent(input({
    eventType: "correction",
    layer: "reading",
    content: "对上一条阅读记录的事实修正。",
    supersedes: "reading-memory-original"
  }));
  assert.equal(event.supersedes, "reading-memory-original");
});
