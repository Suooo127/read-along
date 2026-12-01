const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mapResultSources,
  searchTavily
} = require("../lib/flo-web-research");

test("web result mapping keeps only bounded presentable sources", () => {
  const sources = mapResultSources([
    { title: "一条资料", url: "https://example.org/one", content: "可展示的摘要" },
    { title: "没有链接的资料", content: "不展示" }
  ]);
  assert.deepEqual(sources, [{
    title: "一条资料",
    url: "https://example.org/one",
    snippet: "可展示的摘要"
  }]);
});

test("missing Tavily configuration fails closed without a network request", async () => {
  const before = process.env.TAVILY_API_KEY;
  delete process.env.TAVILY_API_KEY;
  const result = await searchTavily("test query");
  assert.deepEqual(result, { available: false, reason: "not_configured", sources: [] });
  if (before !== undefined) process.env.TAVILY_API_KEY = before;
});
