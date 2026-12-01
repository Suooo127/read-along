const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

const DATA_DIR = process.env.FLO_CONVERSATION_DIR || path.join(__dirname, "..", "data", "flo-conversations");

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function safeBookId(bookId) {
  return String(bookId || "unknown")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
}

function conversationFile(bookId) {
  return path.join(
    DATA_DIR,
    `${safeBookId(bookId)}.json`
  );
}

function deletedFile(bookId) {
  return path.join(DATA_DIR, `${safeBookId(bookId)}.deleted.json`);
}

function deletedConversationIds(bookId) {
  try {
    const data = JSON.parse(fs.readFileSync(deletedFile(bookId), "utf8"));
    return new Set(Array.isArray(data) ? data.map(String) : []);
  } catch { return new Set(); }
}

function markDeleted(bookId, ids) {
  const deleted = deletedConversationIds(bookId);
  for (const id of ids) if (id != null) deleted.add(String(id));
  ensureDir();
  const file = deletedFile(bookId), temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify([...deleted]), "utf8");
  fs.renameSync(temp, file);
}

function loadConversations(bookId) {
  ensureDir();

  const file = conversationFile(bookId);

  try {
    if (!fs.existsSync(file)) return [];

    const raw = fs.readFileSync(file, "utf8");
    const data = JSON.parse(raw);

    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.error(
      "FLO CONVERSATION HISTORY LOAD ERROR",
      err
    );

    return [];
  }
}

function saveConversations(bookId, conversations) {
  ensureDir();

  const file = conversationFile(bookId);
  const temp = `${file}.tmp`;

  fs.writeFileSync(
    temp,
    JSON.stringify(conversations, null, 2),
    "utf8"
  );

  fs.renameSync(temp, file);
}

function normalizeConversation(session) {
  if (!session) {
    throw new Error("conversation session is required");
  }

  const bookId = session.book || "unknown";
  return {
    id: session.id || `flo-${Date.now()}`,
    book: bookId,
    chapter:
      session.chapter ?? null,
    chapterTitle:
      session.chapterTitle || null,
    anchor:
      session.anchor && typeof session.anchor === "object"
        ? {
            page: Number.isInteger(Number(session.anchor.page)) ? Number(session.anchor.page) : null,
            exact: String(session.anchor.exact || "").trim().slice(0, 1600),
            // A conversation opened from “问 Flo 的看法” belongs to this
            // user annotation. It is deliberately absent for free-form chat.
            annotationId: String(session.anchor.annotationId || "").trim().slice(0, 180) || null
          }
        : null,
    createdAt:
      session.createdAt || null,
    // An active session has no end time. Do not invent one, or a refresh will
    // make an unfinished mobile conversation look closed.
    endedAt: session.endedAt || null,
    messages:
      Array.isArray(session.messages)
        ? session.messages.map(message => ({
            ...message
          }))
        : []
  };
}

function sameReadingTrace(left, right) {
  if (!left || !right) return false;
  if (String(left.id || "") && String(left.id || "") === String(right.id || "")) return true;
  if (
    String(left.book || "") !== String(right.book || "") ||
    Number(left.chapter) !== Number(right.chapter) ||
    !Number.isFinite(Number(left.chapter))
  ) return false;

  // A "trace" means one place in a chapter, not the entire chapter. The old
  // chapter-wide merge made deleting one failed conversation erase an
  // unrelated successful one from the same chapter.
  const leftAnchor = left.anchor || {};
  const rightAnchor = right.anchor || {};
  const leftAnnotation = String(leftAnchor.annotationId || "").trim();
  const rightAnnotation = String(rightAnchor.annotationId || "").trim();
  if (leftAnnotation || rightAnnotation) return Boolean(leftAnnotation && leftAnnotation === rightAnnotation);

  const leftPage = Number(leftAnchor.page);
  const rightPage = Number(rightAnchor.page);
  const leftExact = String(leftAnchor.exact || "").trim();
  const rightExact = String(rightAnchor.exact || "").trim();
  return Number.isInteger(leftPage) && leftPage === rightPage && Boolean(leftExact) && leftExact === rightExact;
}

function mergeTraceSessions(sessions, incoming) {
  const all = [...sessions, incoming]
    .filter(Boolean)
    .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
  const canonical = all[0] || incoming;
  const seen = new Map();
  const byId = new Map();
  const messages = [];
  for (const session of all) {
    for (const message of Array.isArray(session.messages) ? session.messages : []) {
      const key = `${message.role || ""}\u0000${message.time || ""}\u0000${message.text || ""}`;
      const priorIndex = message.id && byId.has(message.id) ? byId.get(message.id) : seen.get(key);
      if (priorIndex !== undefined) {
        const prior = messages[priorIndex];
        // A stale full-session autosave must not undo an explicit highlight edit.
        if (Number(message.highlightsUpdatedAt || 0) > Number(prior.highlightsUpdatedAt || 0)) {
          prior.highlights = message.highlights;
          prior.highlightsUpdatedAt = message.highlightsUpdatedAt;
        }
        if (Date.parse(message.editedAt || '') > (Date.parse(prior.editedAt || '') || 0)) {
          prior.text = message.text;
          prior.originalText = message.originalText;
          prior.editedAt = message.editedAt;
        }
        if (!prior.id && message.id) prior.id = message.id;
        if (prior.id) byId.set(prior.id, priorIndex);
        seen.set(key, priorIndex);
        continue;
      }
      seen.set(key, messages.length);
      if (message.id) byId.set(message.id, messages.length);
      messages.push({ ...message });
    }
  }
  return {
    ...canonical,
    ...incoming,
    id: canonical.id,
    createdAt: canonical.createdAt || incoming.createdAt || null,
    endedAt: incoming.endedAt || null,
    anchor: incoming.anchor || canonical.anchor || null,
    messages
  };
}

function saveTraceSession(session) {
  const normalized = normalizeConversation(session);
  if (deletedConversationIds(normalized.book).has(String(normalized.id))) {
    throw new Error("conversation_deleted");
  }
  const conversations = loadConversations(normalized.book);
  const related = conversations.filter(item => sameReadingTrace(item, normalized));
  const merged = mergeTraceSessions(related, normalized);
  const next = conversations.filter(item => !sameReadingTrace(item, normalized));
  next.push(merged);
  saveConversations(normalized.book, next);
  return merged;
}

function upsertConversation(session) {
  return saveTraceSession(session);
}

function saveConversation(session) {
  return saveTraceSession({
    ...session,
    endedAt: session?.endedAt || Date.now()
  });
}

function getConversations(bookId) {
  return loadConversations(bookId);
}

function deleteConversation(bookId, conversationId) {

  const conversations = loadConversations(bookId);

  const next = conversations.filter(
    session =>
      String(session.id) !== String(conversationId)
  );

  // Tombstone the identity before a late autosave can recreate the trace.
  markDeleted(bookId, [conversationId]);
  saveConversations(
    bookId,
    next
  );

  return next;
}

function deleteConversationsForAnnotation(bookId, annotationId, quote = "") {
  const targetId = String(annotationId || "").trim();
  const targetQuote = String(quote || "").trim();
  if (!targetId && !targetQuote) return { conversations: loadConversations(bookId), deleted: 0 };
  const conversations = loadConversations(bookId);
  const belongsToAnnotation = (session) => {
    if (targetId && String(session?.anchor?.annotationId || "") === targetId) return true;
    // Compatibility clean-up for old, failed sessions created before anchors
    // carried annotation ids: only remove an unanswered session that quotes
    // the deleted passage. Completed old conversations remain untouched.
    const messages = Array.isArray(session?.messages) ? session.messages : [];
    const hasFloReply = messages.some(message => message?.role === "assistant" && String(message?.text || "").trim());
    return Boolean(targetQuote && !hasFloReply && messages.some(message => message?.role === "user" && String(message?.text || "").includes(targetQuote)));
  };
  const next = conversations.filter(session => !belongsToAnnotation(session));
  if (next.length !== conversations.length) {
    markDeleted(bookId, conversations.filter(belongsToAnnotation).map(session => session.id));
    saveConversations(bookId, next);
  }
  return { conversations: next, deleted: conversations.length - next.length };
}

// A correction changes only the reader-facing copy. The original text remains
// attached to the message so a later audit can distinguish what was first
// generated from a factual/display correction.
function updateConversationMessage(bookId, conversationId, messageIndex, text) {
  const nextText = String(text || "").trim();
  const index = Number(messageIndex);
  if (!nextText) throw new Error("message text is required");
  if (!Number.isInteger(index) || index < 0) throw new Error("message index is invalid");
  const conversations = loadConversations(bookId);
  const session = conversations.find(item => String(item.id) === String(conversationId));
  if (!session) throw new Error("conversation not found");
  if (!Array.isArray(session.messages) || !session.messages[index]) throw new Error("message not found");
  const message = session.messages[index];
  if (message.originalText == null) message.originalText = String(message.text || "");
  message.text = nextText.slice(0, 12000);
  message.editedAt = new Date().toISOString();
  saveConversations(bookId, conversations);
  return session;
}

function updateConversationHighlights(bookId, conversationId, messageIndex, highlights) {
  if (!Array.isArray(highlights) || highlights.length > 60) throw new Error('高光数量有误');
  const conversations = loadConversations(bookId);
  const session = conversations.find(item => String(item.id) === String(conversationId));
  const index = Number(messageIndex);
  const message = Number.isInteger(index) && index >= 0 ? session?.messages?.[index] : null;
  if (!message) throw new Error('对话已不存在');
  const terms = [...new Set(highlights.map(String))];
  if (terms.some(term => !term.trim() || term.length > 600 || !String(message.text || '').includes(term))) {
    throw new Error('请选取对话中的原句，每句最多 600 个字');
  }
  message.id ||= randomUUID();
  message.highlights = terms;
  message.highlightsUpdatedAt = Math.max(Date.now(), Number(message.highlightsUpdatedAt || 0) + 1);
  saveConversations(bookId, conversations);
  return session;
}

function getChapterConversations(
  bookId,
  chapter
) {
  return loadConversations(bookId)
    .filter(
      session =>
        Number(session.chapter) ===
        Number(chapter)
    );
}

function getPageConversations(
  bookId,
  chapter,
  page
) {
  return loadConversations(bookId)
    .map(session => ({
      ...session,

      messages:
        Array.isArray(session.messages)
          ? session.messages.filter(
              message =>
                Number(message.chapter) ===
                  Number(chapter) &&
                Number(message.page) ===
                  Number(page)
            )
          : []
    }))
    .filter(
      session =>
        session.messages.length > 0
    );
}

module.exports = {
  saveConversation,
  upsertConversation,
  deleteConversation,
  deletedConversationIds,
  deleteConversationsForAnnotation,
  updateConversationMessage,
  updateConversationHighlights,
  getConversations,
  getChapterConversations,
  getPageConversations
};
