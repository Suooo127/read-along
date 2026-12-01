const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDecision, decideWebResearch } = require("../lib/flo-web-intent");

test("semantic web router accepts structured decisions without relying on trigger words", () => {
  assert.deepEqual(
    parseDecision('{"lookup":true,"query":"贝希摩斯 约伯记"}'),
    { lookup: true, query: "贝希摩斯 约伯记" }
  );
  assert.deepEqual(
    parseDecision('{"lookup":false,"query":""}'),
    { lookup: false, query: "" }
  );
});

test("explicit web toggle always requests contextual lookup without a magic phrase", async () => {
  const oldDeepseek = process.env.DEEPSEEK_API_KEY, oldOpenAI = process.env.OPENAI_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const decision = await decideWebResearch({
      userMessage: "好呀，就查刚才那个",
      recentMessages: [{ role: "assistant", text: "要不要查《好骨头》英文原文？" }],
      readingContext: { currentBookTitle: "好骨头", pageText: "一首诗" },
      forceLookup: true
    });
    assert.equal(decision.lookup, true);
    assert.match(decision.query, /英文原文/);
  } finally {
    if (oldDeepseek === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = oldDeepseek;
    if (oldOpenAI === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldOpenAI;
  }
});
