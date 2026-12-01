const { execFile } = require("child_process");

// Optional adapter for a local BGE-M3 helper. It is deliberately disabled
// unless READING_MEMORY_SEMANTIC_COMMAND is configured. The read-along server
// must remain useful when the model, helper, or index is unavailable.
function parseCommand(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  const parts = text.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
  return parts.map((part) => part.replace(/^(["'])|(["'])$/g, ""));
}

function runSemanticRecall({ query, bookId, chapter, limit = 3 } = {}) {
  const command = parseCommand(process.env.READING_MEMORY_SEMANTIC_COMMAND);
  if (!command || !query) return Promise.resolve({ events: [], reason: "disabled" });

  const args = [
    ...command.slice(1),
    "--query", String(query).slice(0, 1200),
    "--limit", String(Math.max(1, Math.min(5, Number(limit) || 3)) )
  ];
  if (bookId) args.push("--book", String(bookId).slice(0, 200));
  if (Number.isInteger(chapter)) args.push("--chapter", String(chapter));

  return new Promise((resolve) => {
    const child = execFile(command[0], args, {
      timeout: Math.max(300, Math.min(2000, Number(process.env.READING_MEMORY_SEMANTIC_TIMEOUT_MS) || 1200)),
      maxBuffer: 512 * 1024,
      windowsHide: true
    }, (error, stdout) => {
      if (error) return resolve({ events: [], reason: "unavailable" });
      try {
        const parsed = JSON.parse(String(stdout || ""));
        if (!parsed || !Array.isArray(parsed.events)) {
          return resolve({ events: [], reason: "invalid" });
        }
        return resolve({
          events: parsed.events.slice(0, Math.max(1, Math.min(5, Number(limit) || 3))),
          reason: parsed.events.length ? "semantic_relevant" : "semantic_below_threshold"
        });
      } catch {
        return resolve({ events: [], reason: "invalid" });
      }
    });
    child.unref?.();
  });
}

module.exports = { runSemanticRecall };
