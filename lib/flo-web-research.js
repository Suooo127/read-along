const https = require("https");

function compactText(value = "") {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function mapResultSources(items = []) {
  return (Array.isArray(items) ? items : [])
    .map((item) => ({
      title: String(item.title || "未命名来源").slice(0, 160),
      url: String(item.url || "").slice(0, 900),
      snippet: compactText(item.content || item.snippet || "").slice(0, 450)
    }))
    .filter((item) => item.url)
    .slice(0, 7);
}

function requestJson(options, payload, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const encodedPayload = JSON.stringify(payload);
    const request = https.request({
      ...options,
      headers: {
        ...(options.headers || {}),
        "content-length": Buffer.byteLength(encodedPayload)
      }
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`web_search_http_${response.statusCode}`));
          return;
        }
        try { resolve(JSON.parse(body)); } catch { reject(new Error("web_search_invalid_json")); }
      });
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error("web_search_timeout")));
    request.on("error", reject);
    request.write(encodedPayload);
    request.end();
  });
}

async function searchTavily(query = "", { readingContext = {} } = {}) {
  // TAVILY_API_KEY is the documented setting. Keep the short alias for a
  // hand-configured PM2 deployment, so a valid key is not silently ignored.
  const apiKey = process.env.TAVILY_API_KEY || process.env.TAVILY_KEY;
  const normalizedQuery = compactText(query).slice(0, 600);
  if (!apiKey || !normalizedQuery) return { available: false, reason: "not_configured", sources: [] };

  try {
    const result = await requestJson({
      hostname: "api.tavily.com",
      path: "/search",
      method: "POST",
      headers: { "content-type": "application/json" }
    }, {
      api_key: apiKey,
      query: normalizedQuery,
      topic: "general",
      search_depth: "basic",
      max_results: 7,
      include_answer: false,
      include_raw_content: false
    });
    const sources = mapResultSources(result.results);
    return {
      available: true,
      reason: sources.length ? "found" : "no_relevant_sources",
      query: normalizedQuery,
      sources
    };
  } catch (error) {
    return { available: false, reason: error.message || "unavailable", sources: [] };
  }
}

module.exports = {
  mapResultSources,
  searchTavily
};
