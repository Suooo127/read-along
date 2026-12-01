const assert = require("node:assert/strict");
const test = require("node:test");
const { qualifyFloTrace } = require("../lib/flo-trace-qualification");

test("Flo trace rejects missing proof", () => {
  assert.equal(qualifyFloTrace({ quote: "原文" }).ok, false);
});

test("Flo trace accepts bounded provenance proof", () => {
  const result = qualifyFloTrace({
    quote: "原文",
    traceProof: { source: "flo-reading-interest", reason: "在此处持续停留并形成具体阅读兴趣", confidence: 0.82 }
  });
  assert.equal(result.ok, true);
  assert.equal(result.proof.confidence, 0.82);
});

test("Flo trace rejects low confidence", () => {
  assert.equal(qualifyFloTrace({ quote: "原文", traceProof: { source: "x", reason: "y", confidence: 0.4 } }).reason, "trace_confidence_invalid");
});
