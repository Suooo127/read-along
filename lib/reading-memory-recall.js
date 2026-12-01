const { readReadingMemoryEvents } = require("./reading-memory");
const { runSemanticRecall } = require("./reading-memory-semantic");
const { deletedConversationIds } = require("./flo-conversation-history");

function isDeletedSessionMemory(event) {
  if (event?.source?.type !== "conversation-session") return false;
  const bookId = event.anchor?.bookId;
  return Boolean(bookId && deletedConversationIds(bookId).has(String(event.source.eventId || "")));
}

function filterDeletedCompanionEvents(events, filePath) {
  if (!Array.isArray(events) || !filePath) return events || [];
  const deleted = readReadingMemoryEvents({ filePath }).filter(isDeletedSessionMemory).map(event => ({
    bookId: String(event.anchor?.bookId || ""),
    excerpt: String(event.content || "").slice(0, 1000).replace(/\s+/g, " ").trim()
  })).filter(item => item.bookId && item.excerpt);
  if (!deleted.length) return events;
  return events.filter(event => {
    if (event?.type !== "qualified_muse") return true;
    const content = String(event.content || "").replace(/\s+/g, " ").trim();
    return !deleted.some(item => content.includes(`《${item.bookId}》`) && content.includes(item.excerpt));
  });
}

const STOP_WORDS = new Set([
  "我们", "这里", "这个", "那个", "然后", "现在", "觉得", "一下", "可以", "什么"
]);

function tokens(text) {
  const value = String(text || "").toLowerCase();
  const chunks = value.match(/[\p{L}\p{N}]{2,}/gu) || [];
  const cjk = [...value].filter((char) => /[\u4e00-\u9fff]/u.test(char));
  return [...new Set([...chunks, ...cjk])].filter((token) => !STOP_WORDS.has(token));
}

function recallReadingMemory({
  userMessage = "",
  readingContext = {},
  filePath,
  limit = 3
} = {}) {
  const message = String(userMessage || "").trim();
  if (!message || !filePath) return { events: [], reason: "no_query" };
  const all = readReadingMemoryEvents({ filePath }).filter(event => !isDeletedSessionMemory(event));
  if (!all.length) return { events: [], reason: "empty" };

  const book = readingContext.currentBook || readingContext.book || null;
  const chapter = Number(readingContext.currentChapter ?? readingContext.chapter);
  const queryTokens = tokens(message);
  const explicitRecall = /之前|上次|记得|想起|回到|那段|这本书|这里|标记|划线|便签|我们聊过|共读/u.test(message);
  if (!explicitRecall && queryTokens.length === 0) return { events: [], reason: "no_meaningful_signal" };

  const scored = all.map((event) => {
    if (!event || !["reading_trace", "muse", "relationship_evidence"].includes(event.eventType)) return null;
    const sameBook = Boolean(book && event.anchor?.bookId === book);
    const sameChapter = sameBook && Number.isInteger(chapter) && event.anchor?.chapter === chapter;
    const haystack = `${event.content || ""} ${event.anchor?.exact || ""}`.toLowerCase();
    const overlap = queryTokens.reduce((count, token) => count + (haystack.includes(token) ? 1 : 0), 0);
    // 当前书籍/章节只是范围信号，不能单独触发召回；必须有明确回忆意图
    // 或内容词命中，避免普通聊天被旧阅读记录打断。
    if (!explicitRecall && overlap === 0) return null;
    let score = overlap * 3;
    if (sameBook) score += 2;
    if (sameChapter) score += 2;
    if (explicitRecall && sameBook) score += 1;
    return { event, score, sameBook, sameChapter, overlap };
  }).filter(Boolean)
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score || String(b.event.occurredAt).localeCompare(String(a.event.occurredAt)))
    .slice(0, Math.max(1, Math.min(5, Number(limit) || 3)));

  return {
    events: scored.map(({ event, score, sameBook, sameChapter, overlap }) => ({
      id: event.id,
      eventType: event.eventType,
      perspective: event.perspective,
      content: String(event.content || "").slice(0, 800),
      occurredAt: event.occurredAt,
      anchor: event.anchor ? {
        bookId: event.anchor.bookId,
        chapter: event.anchor.chapter,
        exact: String(event.anchor.exact || "").slice(0, 500)
      } : null,
      source: event.source,
      relevance: { score, sameBook, sameChapter, overlap }
    })),
    reason: scored.length ? "relevant" : "below_threshold"
  };
}

module.exports = { recallReadingMemory, filterDeletedCompanionEvents };

async function recallReadingMemoryAsync(options = {}) {
  const lexical = recallReadingMemory(options);
  // Semantic search is an optional second pass. A useful lexical result is
  // already sufficient and avoids starting a model helper on every message.
  if (lexical.events.length || lexical.reason === "no_query" || lexical.reason === "empty") {
    return lexical;
  }
  const semantic = await runSemanticRecall({
    query: options.userMessage,
    bookId: options.readingContext?.currentBook || options.readingContext?.book,
    chapter: Number(options.readingContext?.currentChapter ?? options.readingContext?.chapter),
    limit: options.limit
  });
  if (!semantic.events.length) return lexical;
  return { ...semantic, events: semantic.events.filter(event => !isDeletedSessionMemory(event)).map((event) => ({
    ...event,
    content: String(event.content || "").slice(0, 800),
    relevance: { ...(event.relevance || {}), mode: "bge-m3" }
  })) };
}

module.exports.recallReadingMemoryAsync = recallReadingMemoryAsync;
