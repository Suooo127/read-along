const fs = require("fs");
const path = require("path");

const OUTBOX_LOG = path.join(__dirname, "..", "data", "outbox.log");

const WEBHOOK = process.env.READING_PUSH_WEBHOOK || "";
const PUSH_ENABLED = Boolean(WEBHOOK);

function logOutbox(status) {
  const line = `${new Date().toISOString()} [${status}]\n`;
  try {
    fs.appendFileSync(OUTBOX_LOG, line);
  } catch {}
}

// webhook：POST 出去，结果异步记日志
function pushWebhook(text) {
  fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "reading", text, createdAt: new Date().toISOString() }),
  })
    .then((r) => logOutbox(r.ok ? "SENT" : `HTTP-${r.status}`))
    .catch(() => logOutbox("ERROR"));
  return { ok: true };
}

function enqueueSystemMessage(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return { ok: false, reason: "empty" };

  if (!PUSH_ENABLED) {
    logOutbox("DRY-RUN");
    return { ok: true, dryRun: true };
  }

  try {
    return pushWebhook(trimmed);
  } catch (error) {
    logOutbox("ERROR");
    return { ok: false, reason: String(error?.message || error) };
  }
}

module.exports = { enqueueSystemMessage, PUSH_ENABLED };
