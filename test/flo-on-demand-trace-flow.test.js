const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const reader = fs.readFileSync(path.join(root, "web", "reader.html"), "utf8");

test("Flo trace generation is explicit and idempotent after an accepted interest", () => {
  assert.match(server, /p === "\/api\/flo\/trace"/);
  assert.match(server, /prior\.traceAnnotationId/);
  assert.match(server, /generateFloReadingTrace/);
  assert.match(server, /recordFloTraceMemory/);
  const traceWriter = server.slice(server.indexOf('function recordFloTraceMemory'), server.indexOf('function pushOpen'));
  assert.doesNotMatch(traceWriter, /appendSelfCoreExperience/);
  assert.match(reader, /apiPost\('\/flo\/trace'/);
  assert.match(reader, /flo-mark-option/);
  assert.match(reader, /flo-thought-option/);
  assert.match(reader, /我先停在这里：/);
  assert.match(reader, /formatFloInterestMessage/);
  assert.match(reader, /原文：\$\{quote\}/);
  assert.match(server, /readingInterest:/);
  assert.match(reader, /标记浮出来了/);
});
