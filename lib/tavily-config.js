const fs = require("node:fs");
const path = require("node:path");
const { readSettingsFile, writeSettingsFile } = require("./settings-file");

const file = path.join(__dirname, "..", "data", "tavily.json");

function tavilyConfig() {
  const saved = readSettingsFile(file)?.apiKey;
  const apiKey = saved || process.env.TAVILY_API_KEY || process.env.TAVILY_KEY;
  return { apiKey, source: saved ? "web" : apiKey ? "environment" : null };
}

function tavilySettingsStatus() {
  const { source } = tavilyConfig();
  return { configured: Boolean(source), source };
}

function saveTavilyKey(apiKey) {
  writeSettingsFile(file, { apiKey });
}

function clearTavilyKey() {
  fs.rmSync(file, { force: true });
}

module.exports = { tavilyConfig, tavilySettingsStatus, saveTavilyKey, clearTavilyKey };
