function modelConfig() {
  const compatibleKey = process.env.READING_AI_API_KEY;
  const deepseekKey = !compatibleKey && process.env.DEEPSEEK_API_KEY;
  const apiKey = compatibleKey || deepseekKey || process.env.OPENAI_API_KEY;
  const baseURL = process.env.READING_AI_BASE_URL ||
    (deepseekKey ? "https://api.deepseek.com" : "https://api.openai.com/v1");
  const model = process.env.READING_AI_MODEL || (deepseekKey ? "deepseek-v4-flash" : "");
  return { apiKey, baseURL, model, configured: Boolean(apiKey && model) };
}

module.exports = { modelConfig };
