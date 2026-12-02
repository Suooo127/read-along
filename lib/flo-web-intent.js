const { modelConfig } = require("./model-config");
const OpenAI = require("openai");

function compactText(value = "") {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function parseDecision(content = "") {
  const text = String(content || "").trim();
  const candidate = text.match(/\{[\s\S]*\}/)?.[0] || "";
  try {
    const parsed = JSON.parse(candidate);
    return {
      lookup: parsed.lookup === true,
      query: compactText(parsed.query || "").slice(0, 600)
    };
  } catch {
    return null;
  }
}

// This is a semantic router, not a keyword list. It runs before each reader
// reply so “could you check that?” and a plainly worded factual request are
// understood from their meaning and the current page, not magic phrasing.
async function decideWebResearch({ userMessage = "", readingContext = {}, recentMessages = [], forceLookup = false } = {}) {
  const { apiKey, baseURL, model, configured } = modelConfig();
  const message = compactText(userMessage).slice(0, 1200);
  const lastAssistant = [...recentMessages].reverse().find(item => item?.role === "assistant")?.text || "";
  const forcedQuery = compactText([readingContext.currentBookTitle, readingContext.currentChapterTitle,
    lastAssistant.slice(0, 250), message, readingContext.pageText?.slice(0, 180)].filter(Boolean).join(" ")).slice(0, 600);
  if (!configured || !message) return forceLookup && forcedQuery
    ? { lookup: true, query: forcedQuery, reason: "user_selected_web" }
    : { lookup: false, query: "", reason: "router_unavailable" };

  const pageContext = compactText([
    readingContext.currentBookTitle,
    readingContext.currentChapterTitle,
    readingContext.pageText,
    readingContext.chapterText
  ].filter(Boolean).join("\n")).slice(0, 2600);

  try {
    const client = new OpenAI({ apiKey, baseURL, fetchOptions: { redirect: "error" } });
    const response = await client.chat.completions.create({
      model,
      temperature: 0,
      max_tokens: 160,
      messages: [{
        role: "system",
        content: `You are a narrow routing component for a reading companion. ${forceLookup ? "The user explicitly selected web lookup for this turn. You MUST return lookup:true and formulate a standalone search query from the current message, preceding assistant turn and reading page." : "Decide from meaning, not keywords, whether the user expects an external web lookup in this turn. Route factual verification, background, sources, current information or a request to find something; do not route ordinary interpretation or emotion."} Return JSON only: {"lookup":true|false,"query":"..."}.`
      }, {
        role: "user",
        content: JSON.stringify({ message, precedingAssistant: String(lastAssistant).slice(0, 500), currentReading: pageContext })
      }]
    });
    const decision = parseDecision(response.choices?.[0]?.message?.content);
    if (!decision) return forceLookup && forcedQuery
      ? { lookup: true, query: forcedQuery, reason: "user_selected_web" }
      : { lookup: false, query: "", reason: "router_invalid" };
    return {
      lookup: forceLookup ? Boolean(decision.query || forcedQuery) : decision.lookup && Boolean(decision.query),
      query: forceLookup ? (decision.query || forcedQuery) : (decision.lookup ? decision.query : ""),
      reason: forceLookup ? "user_selected_web" : (decision.lookup ? "semantic_intent" : "not_requested")
    };
  } catch {
    return forceLookup && forcedQuery
      ? { lookup: true, query: forcedQuery, reason: "user_selected_web" }
      : { lookup: false, query: "", reason: "router_unavailable" };
  }
}

module.exports = { parseDecision, decideWebResearch };
