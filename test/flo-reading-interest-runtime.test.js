const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateFloReadingInterest } = require("../lib/flo-reading-interest-runtime");

const anchor = { book: "book-1", chapter: 2, page: 3 };
const passage = "这是一段足够长的原文，用来验证 Flo 的兴趣判断不会因为空白或模糊信息而被触发。";

test("reading-interest runtime preserves a concrete anchored positive judgment", async () => {
  const result = await evaluateFloReadingInterest({
    passage, anchor,
    createCompletion: async () => JSON.stringify({ interested: true, reason: "这里的转折让我想停下来。", confidence: 0.82 })
  });
  assert.equal(result.interested, true);
  assert.deepEqual(result.candidate.anchor, anchor);
});

test("reading-interest runtime treats silence and malformed claims as silence", async () => {
  const silent = await evaluateFloReadingInterest({ passage, anchor, createCompletion: async () => '{"interested":false}' });
  const weak = await evaluateFloReadingInterest({ passage, anchor, createCompletion: async () => '{"interested":true,"reason":"嗯","confidence":0.2}' });
  assert.equal(silent.interested, false);
  assert.equal(weak.interested, false);
});
