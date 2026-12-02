const { modelConfig } = require("./model-config");
const OpenAI = require("openai");

function parseTraceResponse(value, passage) {
  let parsed;
  try { parsed = typeof value === "string" ? JSON.parse(value) : value; } catch { return { ok: false, reason: "invalid_model_json" }; }
  const quote = String(parsed?.quote || "").trim();
  const comment = String(parsed?.comment || "").trim();
  const confidence = Number(parsed?.confidence);
  if (!quote || quote.includes("\n") || !Number.isFinite(confidence) || confidence < 0.7 || confidence > 1) {
    return { ok: false, reason: "trace_evidence_invalid" };
  }
  if (!String(passage).includes(quote)) return { ok: false, reason: "trace_quote_not_exact" };
  return { ok: true, quote, comment: comment.slice(0, 600), confidence };
}

async function generateFloReadingTrace({ passage = "", interest = null, createCompletion } = {}) {
  const text = String(passage || "").trim().slice(0, 5000);
  if (!interest?.reason || text.length < 20) return { ok: false, reason: "trace_input_invalid" };
  const { apiKey, baseURL, model, configured } = modelConfig();
  if (!configured && !createCompletion) return { ok: false, reason: "model_unavailable" };
  const completion = createCompletion || (async ({ messages }) => {
    const client = new OpenAI({ apiKey, baseURL, fetchOptions: { redirect: "error" } });
    const response = await client.chat.completions.create({ model, messages, temperature: 0.35, stream: false });
    return response.choices?.[0]?.message?.content || "";
  });
  try {
    let timeoutId;
    const content = await Promise.race([
      completion({ messages: [
        { role: "system", content: "You are a reading companion. The reader explicitly asked to see one mark you genuinely want to leave. Return JSON only: {\"quote\":string,\"comment\":string,\"confidence\":number}. quote must be an exact, short contiguous excerpt from the passage. comment is optional: leave it as an empty string when you only want to underline. If present, comment is a modest first-person reading thought, not a lesson or claim about the user. The reader uses Simplified Chinese, so comment must be in Simplified Chinese. If no exact quote is justified, return {}." },
        { role: "user", content: `Your prior interest: ${interest.reason}\n\nPassage:\n${text}` }
      ] }),
      new Promise((resolve) => { timeoutId = setTimeout(() => resolve(null), 4500); })
    ]);
    clearTimeout(timeoutId);
    if (content === null) return { ok: false, reason: "model_timeout" };
    return parseTraceResponse(content, text);
  } catch {
    return { ok: false, reason: "model_unavailable" };
  }
}

module.exports = { generateFloReadingTrace, parseTraceResponse };
