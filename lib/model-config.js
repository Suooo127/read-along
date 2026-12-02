const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const settingsFile = path.join(__dirname, "..", "data", "ai-model.json");

function readModelSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return null;
  }
}

function modelConfig() {
  const saved = readModelSettings();
  if (saved) return { ...saved, configured: true, source: "web" };
  const compatibleKey = process.env.READING_AI_API_KEY;
  const deepseekKey = !compatibleKey && process.env.DEEPSEEK_API_KEY;
  const apiKey = compatibleKey || deepseekKey || process.env.OPENAI_API_KEY;
  const baseURL = process.env.READING_AI_BASE_URL ||
    (deepseekKey ? "https://api.deepseek.com" : "https://api.openai.com/v1");
  const model = process.env.READING_AI_MODEL || (deepseekKey ? "deepseek-v4-flash" : "");
  return { apiKey, baseURL, model, configured: Boolean(apiKey && model), source: "environment" };
}

function modelSettingsStatus() {
  const { configured, source, baseURL, model } = modelConfig();
  if (!configured) return { configured, source: null };
  return source === "web" ? { configured, source, baseURL, model } : { configured, source };
}

function parseModelSettings(input) {
  const { baseURL, model, apiKey } = input || {};
  if (typeof baseURL !== "string" || baseURL.length > 2048 ||
      typeof model !== "string" || !model.trim() || model.length > 200 ||
      typeof apiKey !== "string" || !/^[!-~]{1,1024}$/.test(apiKey.trim())) {
    throw Object.assign(new Error("请填写 API 地址、模型名称和你自己的 API 密钥。"), { status: 400 });
  }
  const url = URL.parse(baseURL.trim());
  const https = url?.protocol === "https:";
  const localHttp = url?.protocol === "http:" && ["127.0.0.1", "[::1]"].includes(url.hostname);
  if ((!https && !localHttp) || url.username || url.password || url.search || url.hash) {
    throw Object.assign(new Error("请填写服务商的 HTTPS API 基础地址。本机模型可用 127.0.0.1 或 [::1] 的 HTTP 地址。"), { status: 400 });
  }
  return { baseURL: url.href.replace(/\/+$/, ""), model: model.trim(), apiKey: apiKey.trim() };
}

function saveModelSettings(settings) {
  const tempFile = `${settingsFile}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tempFile, JSON.stringify(settings), { mode: 0o600, flag: "wx" });
    fs.renameSync(tempFile, settingsFile);
  } finally {
    fs.rmSync(tempFile, { force: true });
  }
}

function clearModelSettings() {
  fs.rmSync(settingsFile, { force: true });
}

module.exports = { modelConfig, modelSettingsStatus, parseModelSettings, saveModelSettings, clearModelSettings };
