const test = require("node:test");
const assert = require("node:assert/strict");
const { generateFloReadingTrace } = require("../lib/flo-reading-trace-runtime");
const passage = "夜色正在从窗边退去，而桌上的杯子还留着一点温度。";

test("trace runtime accepts only an exact excerpt with bounded evidence", async () => {
  const result = await generateFloReadingTrace({
    passage,
    interest: { reason: "这里的停顿让我想再读一遍。" },
    createCompletion: async () => JSON.stringify({ quote: "桌上的杯子还留着一点温度", comment: "我停在这句的余温里。", confidence: 0.81 })
  });
  assert.equal(result.ok, true);
  assert.equal(result.quote, "桌上的杯子还留着一点温度");
});

test("trace runtime rejects a quote not contained in the current passage", async () => {
  const result = await generateFloReadingTrace({
    passage,
    interest: { reason: "这里值得停下。" },
    createCompletion: async () => JSON.stringify({ quote: "不存在的句子", comment: "不应保存。", confidence: 0.81 })
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "trace_quote_not_exact");
});

test("trace runtime allows Flo to leave a clean underline without a comment", async () => {
  const result = await generateFloReadingTrace({
    passage,
    interest: { reason: "这一句让我想留下来。" },
    createCompletion: async () => JSON.stringify({ quote: "桌上的杯子还留着一点温度", comment: "", confidence: 0.81 })
  });
  assert.equal(result.ok, true);
  assert.equal(result.comment, "");
});
