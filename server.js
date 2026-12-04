#!/usr/bin/env node
// 共读后端：书库 API + 阅读心跳/停留判定 + 批注存储 + AI 推送桥
const http = require("http");
const fs = require("fs");
const path = require("path");

// Explicit environment values take precedence over the local settings file.
function loadRuntimeEnvFile() {
  const file = process.env.READ_ALONG_ENV_FILE || path.join(__dirname, ".env.read-along");
  try {
    for (const rawLine of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (!match || process.env[match[1]] !== undefined) continue;
      const value = match[2].trim().replace(/^(['"])(.*)\1$/, "$2");
      process.env[match[1]] = value;
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn("[reading] could not load .env.read-along:", error.message);
  }
}
loadRuntimeEnvFile();
const store = require("./lib/store");
const {
  runFlo
}=require("./lib/flo-pipeline");
const {
  loadSelfModel
}=require("./lib/flo-self-model-store");
const {
ensureSelfModel
}=require("./lib/flo-self-model-init");
const { enqueueSystemMessage, PUSH_ENABLED } = require("./lib/push");
const {
  buildReadingContext
} = require("./lib/flo-reading-context");

const {
  updatePersonalityFromReading
}=require("./lib/flo-personality-growth");
const {
 createEvolutionProposal
}=require("./lib/flo-personality-evolution");
const {
 loadTimeline
}=require("./lib/flo-personality-timeline");

const {
 createNarrative
}=require("./lib/flo-personality-narrative");

const {
 applyPersonalityGrowth
}=require("./lib/flo-personality-growth-applier");

const {
  saveReadingEvent
} = require("./lib/flo-reading-event");
const { loadReadingEvents } = require("./lib/flo-reading-event-store");
const readingRecords = require("./lib/reading-records");
const {buildReadingWordCloud} = require("./lib/reading-word-cloud");
const READING_STATUS_FILE = path.join(__dirname, "data/reading-records/status.json");
let readingReportCache = null;
let readingWordsCache = null;

const {
  recordMemory,
  deleteMemory
}=require("./lib/flo-memory-service");

const {
  runConversation
} = require("./lib/flo-chat-pipeline");

const {
  composeConversation
} = require("./lib/flo-conversation-composer");

const {
  runConversationRuntime
} = require("./lib/flo-conversation-runtime");

const {
  saveConversation,
  upsertConversation,
  deleteConversation,
  deleteConversationsForAnnotation,
  updateConversationMessage,
  updateConversationHighlights,
  getConversations,
  getChapterConversations,
  getPageConversations
} = require("./lib/flo-conversation-history");

const {
  loadNotes,
  appendNote,
  updateNote,
  markNoteOffered,
  markNotesRead,
  deleteNote
} = require("./lib/flo-reading-notes");

const { parseEpub } = require("./lib/epub");
const { parseTxt } = require("./lib/txt");
const { importParsed } = require("./lib/import");
const { fetchSelfCoreContext, peekSelfCoreContext, appendSelfCoreExperience, buildQualifiedMuseExperience, profileForMessage } = require("./lib/self-core-bridge");
const { appendReadingMemoryEvent } = require("./lib/reading-memory");
const { recallReadingMemoryAsync, filterDeletedCompanionEvents } = require("./lib/reading-memory-recall");
const { qualifyFloTrace } = require("./lib/flo-trace-qualification");
const { qualifyMuseSession } = require("./lib/muse-qualification");
const { analyzeReading } = require("./lib/flo-reading-insight");
const { evaluateFloReadingInterest } = require("./lib/flo-reading-interest-runtime");
const { generateFloReadingTrace } = require("./lib/flo-reading-trace-runtime");
const { searchTavily } = require("./lib/flo-web-research");
const { tavilySettingsStatus, saveTavilyKey, clearTavilyKey } = require("./lib/tavily-config");
const { decideWebResearch } = require("./lib/flo-web-intent");
const { modelConfig, modelSettingsStatus, parseModelSettings, saveModelSettings, clearModelSettings } = require("./lib/model-config");
const OpenAI = require("openai");
const { fetchCompanionContext, publishReadingEvent, publishReadingPresence, requestReadingHandoff } = require("./lib/main-chat-companion-bridge");

const READING_MEMORY_FILE = process.env.READING_MEMORY_FILE ||
  path.join(__dirname, "data/flo-reading/memory-events.jsonl");

function queueReadingMemoryEvent(input) {
  // The reader must never wait on disk I/O for a background memory projection.
  setImmediate(() => {
    try {
      appendReadingMemoryEvent(input, { filePath: READING_MEMORY_FILE });
    } catch (error) {
      console.warn("[reading-memory] event rejected", error.message);
    }
  });
}

const PORT = Number(process.env.READING_PORT || 18004);
const HOST = "127.0.0.1";
// Legacy numeric personality is retained only as an explicit rollback path.
// Self Core is the authority for current self-understanding by default.
const LEGACY_PERSONALITY_ENABLED = process.env.READ_ALONG_LEGACY_PERSONALITY === "1";
if (LEGACY_PERSONALITY_ENABLED) ensureSelfModel();
function legacySelfModel() {
  return LEGACY_PERSONALITY_ENABLED ? loadSelfModel() : {};
}
const DWELL_MS = Number(process.env.READING_DWELL_MS || 15000);
const IDLE_CLOSE_MS = Number(process.env.READING_IDLE_MS || 5 * 60 * 1000);
const DWELL_MIN_S = 5;
const DWELL_MAX_S = 30 * 60;
const FLO_INTEREST_MIN_S = 60;
const FLO_INTEREST_MAX_S = 30 * 60;
const FLO_INTEREST_DEFAULT_S = 5 * 60;
const FLO_UNIT_INTEREST_MIN_S = 2 * 60;
const FLO_UNIT_INTEREST_MAX_S = 60 * 60;
const FLO_UNIT_INTEREST_DEFAULT_S = 12 * 60;
const SAME_ANCHOR_INVITE_TTL_MS = 5 * 60 * 1000;

// 停留时长可被前端设置覆盖（存 state.json），否则用环境变量/默认值
function dwellMsOf(state) {
  const v = Number(state.settings?.dwellMs);
  return Number.isFinite(v) && v >= DWELL_MIN_S * 1000 && v <= DWELL_MAX_S * 1000 ? v : DWELL_MS;
}

function floInterestSecOf(state) {
  const value = Number(state?.settings?.floInterestSec);
  return Number.isInteger(value) && value >= FLO_INTEREST_MIN_S && value <= FLO_INTEREST_MAX_S
    ? value
    : FLO_INTEREST_DEFAULT_S;
}

function floUnitInterestSecOf(state) {
  const value = Number(state?.settings?.floUnitInterestSec);
  return Number.isInteger(value) && value >= FLO_UNIT_INTEREST_MIN_S && value <= FLO_UNIT_INTEREST_MAX_S
    ? value
    : FLO_UNIT_INTEREST_DEFAULT_S;
}

function recordNearbyReadingAttention(bs, input, now) {
  const chapter = Number(input.chapter);
  const page = Number(input.page);
  const duration = Math.max(0, Math.min(3600, Number(input.duration) || 0));
  if (!Number.isInteger(chapter) || !Number.isInteger(page) || duration < 15) return 0;
  const history = Array.isArray(bs.floReadingAttention) ? bs.floReadingAttention : [];
  const eventId = String(input.eventId || `${chapter}:${page}:${now}`);
  const sessionId = String(input.sessionId || 'legacy').slice(0, 100);
  const recent = history.filter(item => now - Number(item.at || 0) <= 30 * 60 * 1000);
  if (!recent.some(item => item.eventId === eventId)) {
    recent.push({ eventId, sessionId, chapter, page, duration, at: now });
  }
  bs.floReadingAttention = recent.slice(-100);
  return recent
    .filter(item => item.sessionId === sessionId && item.chapter === chapter && Math.abs(item.page - page) <= 3)
    .reduce((total, item) => total + Number(item.duration || 0), 0);
}
const READER_NAME = process.env.READING_READER_NAME || "TA";

// ── 推送文案 ──

function pct(bs, manifest) {
  if (!manifest.paraCount) return 0;
  return Math.min(100, Math.round(((bs.furthestSeq + 1) / manifest.paraCount) * 1000) / 10);
}

function fmtDur(ms) {
  const minutes = Math.round((ms || 0) / 60000);
  if (minutes < 60) return `${minutes}分钟`;
  return `${Math.floor(minutes / 60)}小时${minutes % 60}分`;
}

function chapterOfSeq(manifest, seq) {
  let found = manifest.chapters[0];
  for (const ch of manifest.chapters) {
    if (ch.baseSeq <= seq) found = ch;
    else break;
  }
  return found;
}

function readingPassage(bookId, chapterIndex, seqStart, seqEnd) {
  const chapter = store.readChapter(bookId, chapterIndex);
  if (!chapter || !Number.isInteger(seqStart) || !Number.isInteger(seqEnd) || seqEnd < seqStart) return "";
  const first = Math.max(seqStart, Number(chapter.baseSeq));
  const last = Math.min(seqEnd, Number(chapter.baseSeq) + chapter.paragraphs.length - 1);
  if (last < first) return "";
  return chapter.paragraphs.slice(first - chapter.baseSeq, last - chapter.baseSeq + 1)
    .filter((item) => typeof item === "string")
    .join("\n\n")
    .slice(0, 5000);
}

function rememberedInterest(bs, key) {
  return bs.floInterestChecks?.[key] || null;
}

function rememberInterest(bs, key, outcome) {
  const checks = { ...(bs.floInterestChecks || {}) };
  checks[key] = { checkedAt: new Date().toISOString(), candidate: outcome.candidate || null, reason: outcome.reason || null };
  const excess = Object.entries(checks)
    .sort((a, b) => String(a[1].checkedAt).localeCompare(String(b[1].checkedAt)))
    .slice(0, Math.max(0, Object.keys(checks).length - 180));
  for (const [oldKey] of excess) delete checks[oldKey];
  bs.floInterestChecks = checks;
}

// A global five-minute cooldown is not enough: after a real conversation has
// closed, Flo should not reopen the identical reading place with the same
// invitation. Keep a brief per-book cooldown; a later reading can revisit it.
function applySameAnchorInviteGate(floResult, bs, event = {}, now = Date.now()) {
  if (floResult?.decision?.speak !== true) return floResult;
  const book = String(event.book || "");
  const chapter = Number(event.chapter);
  const page = Number(event.page);
  if (!book || !Number.isInteger(chapter) || !Number.isInteger(page)) return floResult;

  const anchors = { ...(bs.floInvitedAnchors || {}) };
  for (const [key, at] of Object.entries(anchors)) {
    if (!Number.isFinite(Date.parse(at)) || now - Date.parse(at) > SAME_ANCHOR_INVITE_TTL_MS) delete anchors[key];
  }
  const key = `${chapter}:${page}`;
  if (anchors[key]) {
    floResult.decision = {
      ...floResult.decision,
      speak: false,
      mode: "silent",
      intent: "silence",
      priority: "low",
      confidence: 0,
      reason: "same_anchor_already_invited",
      blockedBy: "same_anchor_invite_gate"
    };
  } else {
    anchors[key] = new Date(now).toISOString();
  }
  bs.floInvitedAnchors = anchors;
  return floResult;
}

function applyReadingSessionDwellGate(floResult, sessionElapsedSec, state) {
  if (floResult?.decision?.speak !== true) return;
  if (Number(sessionElapsedSec) >= dwellMsOf(state) / 1000) return;
  floResult.decision = {
    ...floResult.decision,
    speak: false,
    mode: "silent",
    intent: "silence",
    reason: "reading_session_too_brief",
    blockedBy: "reading_session_dwell_gate"
  };
}

function recordFloTraceMemory(annotation, body) {
  const comment = annotation.comments?.map((item) => item.text).join(" ") || "";
  const content = `我在共读《${body.bookId}》时停在这段文字上：${annotation.quote}${comment ? `；我想说：${comment}` : ""}`;
  const relatedTo = `reading:${body.bookId}:annotation:${annotation.id}`;
  const anchor = {
    bookId: body.bookId,
    chapter: body.chapter,
    start: { seq: annotation.segments?.[0]?.seq ?? annotation.seq, offset: annotation.startOff },
    end: { seq: annotation.segments?.at(-1)?.seq ?? annotation.seq, offset: annotation.endOff },
    exact: annotation.quote,
    prefix: annotation.selector?.prefix,
    suffix: annotation.selector?.suffix
  };
  queueReadingMemoryEvent({ eventType: "reading_trace", layer: "trace", perspective: "flo", occurredAt: annotation.createdAt, content, anchor, relatedTo,
    source: { project: "read-along", type: "flo-annotation", eventId: annotation.id, ref: `reading:${body.bookId}` } });
}

function pushOpen(bs, manifest) {
  const ch = bs.lastPos ? manifest.chapters[bs.lastPos.chapter] : manifest.chapters[0];
  enqueueSystemMessage(
    `【共读·开卷】${READER_NAME}翻开了《${manifest.title}》（${ch ? ch.title : "开头"} · 进度${pct(bs, manifest)}%）。\n` +
    `共读模式开启：合上书之前请安静陪读。读过的每一页会随阅读推送过来；` +
    `有感悟就写页边批注（POST /api/annotate），没话说就保持沉默。`
  );
}

function pushClose(bs, manifest, { auto = false, sessionMs = 0 } = {}) {
  const minutes = Math.max(1, Math.round(sessionMs / 60000));
  const chars = bs.session ? bs.session.pushedChars : 0;
  const ch = bs.lastPos ? manifest.chapters[bs.lastPos.chapter] : null;
  enqueueSystemMessage(
    `【共读·合卷】${READER_NAME}${auto ? "有一会儿没翻页了，应该是放下了" : "合上了"}《${manifest.title}》。` +
    `这次读了约${minutes}分钟、${chars}字，停在${ch ? ch.title : "开头"}（进度${pct(bs, manifest)}%，本书累计共读${fmtDur(bs.totalReadMs)}）。共读模式结束。`
  );
}

function pushPage(manifest, chapterIdx, texts, bs) {
  const ch = manifest.chapters[chapterIdx];
  enqueueSystemMessage(
    `【共读】${READER_NAME}正读到《${manifest.title}》${ch ? ch.title : ""}：\n${texts.join("\n\n")}\n（进度${pct(bs, manifest)}%）`
  );
}

// ── 停留判定 ──

function evaluatePending(state, bookId) {
  const bs = store.bookState(state, bookId);
  const session = bs.session;
  if (!session || !session.pending) return;
  const pending = session.pending;
  if (Date.now() - pending.since < dwellMsOf(state)) return;

  const manifest = store.readManifest(bookId);
  if (!manifest) return;
  const missing = store.missingSeqs(bs.pushedRanges, pending.seqStart, pending.seqEnd);
  if (!missing.length) return;

  const chapter = store.readChapter(bookId, pending.chapter);
  if (!chapter) return;
  const texts = [];
  let chars = 0;
  for (const seq of missing) {
    const para = chapter.paragraphs[seq - chapter.baseSeq];
    if (typeof para === "string") {
      texts.push(para);
      chars += para.length;
    }
  }
  if (!texts.length) return;

  pushPage(manifest, pending.chapter, texts, bs);
  bs.pushedRanges = store.mergeRange(bs.pushedRanges, missing[0], missing[missing.length - 1]);
  bs.furthestSeq = Math.max(bs.furthestSeq, pending.seqEnd);
  bs.totalPushedChars += chars;
  session.pushedChars += chars;
}

// ── 心跳 ──

function reportReadingPresence(manifest, bs, body, status, dialogue = "") {
  const chapterIndex = Number.isInteger(Number(body?.chapter)) ? Number(body.chapter) : Number(bs?.lastPos?.chapter);
  const chapter = Number.isInteger(chapterIndex) ? manifest?.chapters?.[chapterIndex] : null;
  let excerpt = "";
  try {
    const source = Number.isInteger(chapterIndex) ? store.readChapter(body?.bookId, chapterIndex) : null;
    const seq = Number.isFinite(Number(body?.seqStart)) ? Number(body.seqStart) : Number(bs?.lastPos?.seqTop);
    const index = source && Number.isFinite(seq) ? seq - Number(source.baseSeq || 0) : -1;
    if (source && index >= 0) excerpt = String(source.paragraphs?.[index] || "").slice(0, 520);
  } catch (_) {}
  void publishReadingPresence({
    status,
    bookId: body?.bookId || "",
    bookTitle: manifest?.title || "",
    chapter: Number.isInteger(chapterIndex) ? chapterIndex : null,
    chapterTitle: chapter?.title || "",
    page: Number.isFinite(Number(body?.page)) ? Number(body.page) : null,
    excerpt,
    dialogue
  });
}

function handleBeat(body) {
  const { bookId, event } = body || {};
  const manifest = store.readManifest(bookId);
  if (!manifest) return { status: 404, json: { error: "unknown book" } };

  const state = store.readState();
  const bs = store.bookState(state, bookId);
  const now = Date.now();

  const ensureSession = () => {
    if (bs.session) return;
    bs.session = { openedAt: now, lastBeatAt: now, pending: null, pushedChars: 0 };
    bs.lastOpenedAt = new Date().toISOString();
    // 合卷后2分钟内重开（跳转/查目录的往返）不重复报开卷
    if (!bs.lastClosedAt || now - bs.lastClosedAt > 120000) pushOpen(bs, manifest);
  };

  if (event === "open") {
    if (!bs.session) ensureSession();
    else bs.session.lastBeatAt = now;
  } else if (event === "page" || event === "beat") {
    ensureSession();
    evaluatePending(state, bookId);
    bs.session.lastBeatAt = now;

const readingEvent =
  saveReadingEvent({

    book: bookId,
    chapter: Number(body.chapter),
    page: Number(body.page || 0),

    sessionDuration:
      Math.floor(
        (now - bs.session.openedAt) / 1000
      ),

    pageDwell:
      bs.session.pending
        ? Math.floor(
            (now - bs.session.pending.since) / 1000
          )
        : 0

  });



const readingContext =
  buildReadingContext({
    book: bookId,
    chapter: Number(body.chapter),
    page: Number(body.page || 0),
    duration:
      Math.floor(
        (now - bs.session.openedAt) / 1000
      )
  });

const floResult =
  runFlo({

    currentEvent: {
      type: event,
      book: bookId,
      // A sustained reading signal is time on this page, not merely time
      // since opening the book. Session duration is retained separately.
      duration:
        bs.session.pending
          ? Math.floor((now - bs.session.pending.since) / 1000)
          : 0,
      sessionDuration: Math.floor((now - bs.session.openedAt) / 1000),
      chapter: Number(body.chapter),
      page: Number(body.page || 0)
    },

    readingContext,

    // Reading heartbeats consume only the last reviewed snapshot. Refreshing
    // it is deliberately detached so a slow Self Core never delays reading.
    selfCoreContext: peekSelfCoreContext("brief"),

    floInterestSec: floInterestSecOf(state),

    lastInviteAt: bs.lastFloInviteAt || null,
    now,

    selfModel:
      legacySelfModel()

  });

applySameAnchorInviteGate(floResult, bs, floResult.readingContext?.currentEvent || {
  book: bookId,
  chapter: Number(body.chapter),
  page: Number(body.page || 0)
}, now);

if (floResult.decision.speak === true) {
  bs.lastFloInviteAt = new Date(now).toISOString();
}

// Keep the cache warm without making the heartbeat or reading UI wait.
void fetchSelfCoreContext({ profile: "brief" });

console.log(
  "FLO HEARTBEAT RESULT",
  JSON.stringify(
    floResult,
    null,
    2
  )
);
    const chapter = Number(body.chapter);
    const seqStart = Number(body.seqStart);
    const seqEnd = Number(body.seqEnd);
    if (Number.isInteger(chapter) && Number.isInteger(seqStart) && Number.isInteger(seqEnd) && seqEnd >= seqStart) {
      bs.lastPos = { chapter, seqTop: seqStart, pageKey: String(body.pageKey || "") };
      if (event === "page" || !bs.session.pending || bs.session.pending.pageKey !== String(body.pageKey || "")) {
        bs.session.pending = { pageKey: String(body.pageKey || ""), since: now, chapter, seqStart, seqEnd };
      }
    }

} else if (event === "close") {

if (bs.session) {

evaluatePending(state, bookId);
const closingChapter = Number(body.chapter);
const closingSeq = Number(body.seqStart);
if (Number.isInteger(closingChapter) && Number.isInteger(closingSeq) &&
    manifest.chapters[closingChapter] && closingSeq >= manifest.chapters[closingChapter].baseSeq &&
    closingSeq < manifest.chapters[closingChapter].baseSeq + manifest.chapters[closingChapter].paraCount) {
  bs.lastPos = { chapter: closingChapter, seqTop: closingSeq, pageKey: String(body.pageKey || "") };
}

const sessionMs =
Math.max(
  0,
  now - bs.session.openedAt
);


if (LEGACY_PERSONALITY_ENABLED) {
const observation =
updatePersonalityFromReading([
{
  duration:
    Math.floor(sessionMs / 1000)
}
]);

console.log(
"PERSONALITY MEMORY DEBUG",
JSON.stringify(
observation,
null,
2
)
);

const proposal =
createEvolutionProposal(
  observation
);

console.log(
"EVOLUTION PROPOSAL DEBUG",
JSON.stringify(
proposal,
null,
2
)
);

const selfModel =
loadSelfModel();


if(
proposal &&
selfModel
){

const timeline =
loadTimeline();


const narrative =
createNarrative(
[
  {
    version:
      proposal.version || 2,

    reflection:
      proposal.reason
  }
]
);

console.log(
"TIMELINE DEBUG",
JSON.stringify(
timeline,
null,
2
)
);

console.log(
"NARRATIVE DEBUG",
JSON.stringify(
narrative,
null,
2
)
);

const growthResult =
applyPersonalityGrowth(
 selfModel,
 proposal,
 timeline,
 narrative
);

console.log(
"PERSONALITY GROWTH RESULT",
JSON.stringify(
growthResult,
null,
2
)
);

}
} else {
  console.log("[reading] legacy numeric personality disabled; Self Core remains authoritative");
}


      bs.totalReadMs = (bs.totalReadMs || 0) + sessionMs;
      // 没读出内容且不到1分钟的会话（误点、纯跳转）静默关闭
      if (bs.session.pushedChars > 0 || sessionMs >= 60000) {
        pushClose(bs, manifest, { auto: false, sessionMs });
      }
      bs.lastClosedAt = now;
      bs.session = null;
    }
  } else {
    return { status: 400, json: { error: "bad event" } };
  }

  reportReadingPresence(manifest, bs, body, event === "close" ? "close" : (event === "open" ? "open" : "reading"));
  store.writeState(state);
  return {
    status: 200,
    json: { ok: true, furthestSeq: bs.furthestSeq, progressPct: pct(bs, manifest), pushEnabled: PUSH_ENABLED },
  };
}

// 空闲扫描：心跳断了视为放下书
setInterval(() => {
  try {
    const state = store.readState();
    let dirty = false;
    for (const bookId of Object.keys(state.books)) {
      const bs = state.books[bookId];
      if (bs.session && Date.now() - bs.session.lastBeatAt > IDLE_CLOSE_MS) {
        const manifest = store.readManifest(bookId);
        evaluatePending(state, bookId);
        // 掐掉断连后的空转时间，只算到最后一次心跳
        const sessionMs = Math.max(0, bs.session.lastBeatAt - bs.session.openedAt);
        bs.totalReadMs = (bs.totalReadMs || 0) + sessionMs;
        if (manifest) pushClose(bs, manifest, { auto: true, sessionMs });
        if (manifest) reportReadingPresence(manifest, bs, {
          bookId,
          chapter: bs.lastPos?.chapter,
          seqStart: bs.lastPos?.seqTop
        }, "close");
        bs.session = null;
        dirty = true;
      }
    }
    if (dirty) store.writeState(state);
  } catch (error) {
    console.error("[reading] idle sweep error", error);
  }
}, 60 * 1000);

// ── 批注 ──

function createAnnotation(body, { gate = false } = {}) {
  const { bookId, author, comment } = body || {};
  const manifest = store.readManifest(bookId);
  if (!manifest) return { status: 404, json: { error: "unknown book" } };
  // comment 可以为空，允许纯划线
  if (!["human", "ai"].includes(author)) return { status: 400, json: { error: "author must be human|ai" } };

  let seq;
  let startOff;
  let endOff;
  let quote = String(body.quote || "").trim();

  if (gate) {
    // AI 侧：给原文，服务端在已解锁范围内精确定位
    if (!quote) return { status: 400, json: { error: "quote required" } };
    const state = store.readState();
    const bs = store.bookState(state, bookId);
    const matches = [];
    for (const [rs, re] of bs.pushedRanges) {
      for (let s = rs; s <= re; s += 1) {
        const ch = chapterOfSeq(manifest, s);
        const chapter = store.readChapter(bookId, ch.idx);
        const para = chapter.paragraphs[s - ch.baseSeq];
        if (typeof para !== "string") continue;
        const at = para.indexOf(quote);
        if (at >= 0) matches.push({ seq: s, startOff: at, endOff: at + quote.length, preview: para.slice(0, 40) });
      }
    }
    if (!matches.length) return { status: 404, json: { error: "quote not found in unlocked text（只能批注已解锁的内容，且必须与原文逐字一致）" } };
    if (matches.length > 1) return { status: 409, json: { error: "quote ambiguous, give a longer quote", matches: matches.slice(0, 5) } };
    ({ seq, startOff, endOff } = matches[0]);
  } else {
    // 人类侧：前端给精确锚点。V2 支持跨段选择；V1 的单段字段仍兼容。
    const chapterIdx = Number(body.chapter);
    const chapter = store.readChapter(bookId, chapterIdx);
    if (!chapter) {
      return { status: 400, json: { error: "bad anchor" } };
    }
    const rawSegments = Array.isArray(body.segments) && body.segments.length
      ? body.segments
      : [{ paraIdx: body.paraIdx, startOff: body.startOff, endOff: body.endOff }];
    const segments = [];
    for (const raw of rawSegments) {
      const paraIdx = Number(raw.paraIdx);
      if (!Number.isInteger(paraIdx) || typeof chapter.paragraphs[paraIdx] !== "string") {
        return { status: 400, json: { error: "bad anchor" } };
      }
      const para = chapter.paragraphs[paraIdx];
      const segmentStart = Math.max(0, Number(raw.startOff) || 0);
      const segmentEnd = Math.min(para.length, Number(raw.endOff) || 0);
      if (segmentEnd <= segmentStart) return { status: 400, json: { error: "bad offsets" } };
      segments.push({
        seq: chapter.baseSeq + paraIdx,
        paraIdx,
        startOff: segmentStart,
        endOff: segmentEnd,
        quote: para.slice(segmentStart, segmentEnd)
      });
    }
    if (!segments.length) return { status: 400, json: { error: "bad offsets" } };
    seq = segments[0].seq;
    startOff = segments[0].startOff;
    endOff = segments[segments.length - 1].endOff;
    quote = segments.map((item) => item.quote).join("\n");
    body._segments = segments;
  }

  const annotations = store.readAnnotations(bookId);
  const now = new Date().toISOString();
  const annotation = {
    id: store.newId(),
    seq,
    startOff,
    endOff,
    quote,
    segments: body._segments || [{ seq, startOff, endOff, quote }],
    selector: {
      type: "text-range",
      exact: quote,
      prefix: String(body.prefix || "").slice(0, 300),
      suffix: String(body.suffix || "").slice(0, 300)
    },
    createdBy: author,
    createdAt: now,
    comments: String(comment || "").trim()
  ? [{
      id: store.newId(),
      author,
      text: String(comment).trim(),
      createdAt: now
    }]
  : [],
  };
  annotations.push(annotation);
  store.writeAnnotations(bookId, annotations);
  return { status: 200, json: { ok: true, annotation } };
}

function addComment(bookId, annoId, body) {
  const { author, text } = body || {};
  if (!["human", "ai"].includes(author)) return { status: 400, json: { error: "author must be human|ai" } };
  if (!text || !String(text).trim()) return { status: 400, json: { error: "text required" } };
  const annotations = store.readAnnotations(bookId);
  const annotation = annotations.find((a) => a.id === annoId);
  if (!annotation) return { status: 404, json: { error: "unknown annotation" } };
  const comment = { id: store.newId(), author, text: String(text).trim(), createdAt: new Date().toISOString() };
  annotation.comments.push(comment);
  store.writeAnnotations(bookId, annotations);
  return { status: 200, json: { ok: true, comment } };
}

function deleteComment(bookId, annoId, commentId) {

  const annotations = store.readAnnotations(bookId);

  const annotation =
    annotations.find(
      (a) => a.id === annoId
    );

  if (!annotation) {
    return {
      status: 404,
      json: {
        error: "unknown annotation"
      }
    };
  }


  const next =
    annotation.comments.filter(
      (c) => c.id !== commentId
    );


  if (next.length === annotation.comments.length) {
    return {
      status: 404,
      json: {
        error: "unknown comment"
      }
    };
  }


  annotation.comments = next;


  store.writeAnnotations(
    bookId,
    annotations
  );


  return {
    status: 200,
    json: {
      ok: true
    }
  };

}

function editComment(bookId, annoId, commentId, body) {

  const { text } = body || {};

  if (!text || !String(text).trim()) {
    return {
      status: 400,
      json: {
        error: "text required"
      }
    };
  }

  const annotations = store.readAnnotations(bookId);

  const annotation = annotations.find(
    (a) => a.id === annoId
  );

  if (!annotation) {
    return {
      status: 404,
      json: {
        error: "unknown annotation"
      }
    };
  }


  const comment = annotation.comments.find(
    (c) => c.id === commentId
  );

  if (!comment) {
    return {
      status: 404,
      json: {
        error: "unknown comment"
      }
    };
  }


  comment.text = String(text).trim();

  store.writeAnnotations(
    bookId,
    annotations
  );


  return {
    status: 200,
    json: {
      ok: true,
      comment
    }
  };
}
function deleteAnnotation(bookId, annoId) {

  const annotations =
    store.readAnnotations(bookId);

  const removedAnnotation =
    annotations.find((annotation) => annotation.id === annoId) || null;

  const next =
    annotations.filter(
      (a) => a.id !== annoId
    );

  if (next.length === annotations.length) {
    return {
      status: 404,
      json: {
        error: "unknown annotation"
      }
    };
  }

  store.writeAnnotations(
    bookId,
    next
  );

  // A trace opened from this annotation is not an independent bookmark. When
  // the user removes the source annotation, remove that linked trace as well.
  const removedTraces = deleteConversationsForAnnotation(
    bookId,
    annoId,
    removedAnnotation?.quote || ""
  );

  readingCollections.prune();
  return {
    status: 200,
    json: {
      ok: true,
      removedTraceCount: removedTraces.deleted
    }
  };

}

// ── 书签（读者私有：不推送，也不进 AI 侧 gate） ──

function createBookmark(body) {
  const { bookId } = body || {};
  const manifest = store.readManifest(bookId);
  if (!manifest) return { status: 404, json: { error: "unknown book" } };
  const seq = Number(body.seq);
  if (!Number.isInteger(seq) || seq < 0 || seq >= manifest.paraCount) {
    return { status: 400, json: { error: "bad seq" } };
  }
  const bookmarks = store.readBookmarks(bookId);
  if (bookmarks.some((m) => m.seq === seq)) return { status: 409, json: { error: "bookmark exists" } };
  const ch = chapterOfSeq(manifest, seq);
  const chapter = store.readChapter(bookId, ch.idx);
  const para = chapter ? chapter.paragraphs[seq - ch.baseSeq] : "";
  const bookmark = {
    id: store.newId(),
    seq,
    chapter: ch.idx,
    chapterTitle: ch.title,
    excerpt: String(para || "").slice(0, 40),
    createdAt: new Date().toISOString(),
  };
  bookmarks.push(bookmark);
  bookmarks.sort((a, b) => a.seq - b.seq);
  store.writeBookmarks(bookId, bookmarks);
  return { status: 200, json: { ok: true, bookmark } };
}

function deleteBookmark(bookId, markId) {
  const bookmarks = store.readBookmarks(bookId);
  const next = bookmarks.filter((m) => m.id !== markId);
  if (next.length === bookmarks.length) return { status: 404, json: { error: "unknown bookmark" } };
  store.writeBookmarks(bookId, next);
  return { status: 200, json: { ok: true } };
}

function saveFloMemory(body) {
  const {
    bookId,
    type,
    chapter,
    page,
    range,
    duration
  } = body;

  if (!bookId) {
    return {
      status: 400,
      json: { error: "missing bookId" }
    };
  }

  const events = store.readFloMemory(bookId);

  events.push({
  id: store.newId(),
  type: type || "unknown",
  chapter,
  page,
  range,
  duration,
  createdAt: new Date().toISOString()
});

  store.writeFloMemory(bookId, events);

  return {
    status: 200,
    json: { ok: true }
  };
}

// ── 门禁读取（AI 侧） ──

function gateInfo(bookId) {
  const manifest = store.readManifest(bookId);
  if (!manifest) return { status: 404, json: { error: "unknown book" } };
  const state = store.readState();
  const bs = store.bookState(state, bookId);
  const unlockedChapters = manifest.chapters
    .filter((ch) => ch.baseSeq <= bs.furthestSeq)
    .map((ch) => ({ idx: ch.idx, title: ch.title, baseSeq: ch.baseSeq, paraCount: ch.paraCount }));
  return {
    status: 200,
    json: {
      bookId,
      title: manifest.title,
      author: manifest.author,
      furthestSeq: bs.furthestSeq,
      pushedRanges: bs.pushedRanges,
      progressPct: pct(bs, manifest),
      reading: Boolean(bs.session),
      lastOpenedAt: bs.lastOpenedAt,
      unlockedChapters,
      note: "unlockedChapters 之外的章节标题也是保密的",
    },
  };
}

function gateText(bookId, from, to) {
  const manifest = store.readManifest(bookId);
  if (!manifest) return { status: 404, json: { error: "unknown book" } };
  const state = store.readState();
  const bs = store.bookState(state, bookId);
  const start = Number(from);
  const end = Number(to);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end < start || end - start > 200) {
    return { status: 400, json: { error: "bad range (max 200 paras)" } };
  }
  const paragraphs = [];
  const locked = [];
  for (let seq = start; seq <= end; seq += 1) {
    if (!store.inRanges(bs.pushedRanges, seq)) {
      locked.push(seq);
      continue;
    }
    const ch = chapterOfSeq(manifest, seq);
    const chapter = store.readChapter(bookId, ch.idx);
    const para = chapter.paragraphs[seq - ch.baseSeq];
    if (typeof para === "string") paragraphs.push({ seq, chapter: ch.idx, chapterTitle: ch.title, text: para });
  }
  return { status: 200, json: { paragraphs, locked: locked.length ? `${locked.length}段未解锁` : undefined } };
}

function gateSearch(bookId, q) {
  const manifest = store.readManifest(bookId);
  if (!manifest) return { status: 404, json: { error: "unknown book" } };
  const query = String(q || "").trim();
  if (!query) return { status: 400, json: { error: "q required" } };
  const state = store.readState();
  const bs = store.bookState(state, bookId);
  const hits = [];
  for (const [rs, re] of bs.pushedRanges) {
    for (let seq = rs; seq <= re && hits.length < 20; seq += 1) {
      const ch = chapterOfSeq(manifest, seq);
      const chapter = store.readChapter(bookId, ch.idx);
      const para = chapter.paragraphs[seq - ch.baseSeq];
      if (typeof para === "string" && para.includes(query)) {
        hits.push({ seq, chapter: ch.idx, chapterTitle: ch.title, text: para });
      }
    }
  }
  return { status: 200, json: { hits, scope: "仅已解锁范围" } };
}

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(/[\s\u200b-\u200d\ufeff]/g, "")
    .toLowerCase();
}

function searchLibrary(q, bookId = null) {
  const query = normalizeSearchText(q);
  if (!query) return [];
  const ids = bookId ? [bookId] : store.listBookIds();
  const hits = [];
  for (const id of ids) {
    const manifest = store.readManifest(id);
    if (!manifest) continue;
    const bs = store.bookState(store.readState(), id);
    for (const ch of manifest.chapters || []) {
      const chapter = store.readChapter(id, ch.idx);
      for (let i = 0; i < (chapter?.paragraphs || []).length; i += 1) {
        const seq = ch.baseSeq + i;
        const text = chapter.paragraphs[i];
        if (store.inRanges(bs.pushedRanges || [], seq) && typeof text === "string" && normalizeSearchText(text).includes(query)) {
          hits.push({ source: "book_text", bookId: id, title: manifest.title, chapter: ch.idx, chapterTitle: ch.title, seq, text: text.slice(0, 500) });
        }
      }
    }
    for (const annotation of store.readAnnotations(id)) {
      const comments = Array.isArray(annotation.comments) ? annotation.comments.map(c => c.text).join(" ") : String(annotation.comments || "");
      const text = `${annotation.quote || ""} ${comments}`.trim();
      if (normalizeSearchText(text).includes(query)) hits.push({ source: "my_annotation", bookId: id, title: manifest.title, seq: annotation.seq, text: text.slice(0, 500), anchorId: annotation.id });
    }
    for (const note of loadNotes(id)) {
      if (normalizeSearchText(note.text).includes(query)) hits.push({ source: "my_note", bookId: id, title: manifest.title, chapter: note.chapter, page: note.page, text: String(note.text).slice(0, 500), anchorId: note.id });
    }
    for (const session of getConversations(id)) {
      for (const message of (session.messages || [])) {
        if (normalizeSearchText(message.text).includes(query)) hits.push({ source: message.role === "assistant" ? "flo_conversation" : "my_conversation", bookId: id, title: manifest.title, chapter: session.chapter, chapterTitle: session.chapterTitle, text: String(message.text).slice(0, 500), anchorId: session.id });
      }
    }
  }
  return hits.slice(0, 100);
}

// ── HTTP 路由 ──

function send(res, status, json) {
  const body = JSON.stringify(json);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}

const IMPORT_MAX_BYTES = 50 * 1024 * 1024;

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error("请求内容超过大小限制"), { status: 413 }));
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readBody(req) {
  const raw = await readRawBody(req, 1024 * 1024);
  try {
    return raw.length ? JSON.parse(raw.toString("utf8")) : {};
  } catch {
    throw Object.assign(new Error("bad json"), { status: 400 });
  }
}

const { createCollections, sourceResolver } = require('./lib/reading-collections');
const readingCollections = createCollections({
  file: process.env.READING_COLLECTIONS_FILE || path.join(__dirname, 'data', 'reading-collections', 'collections.json'),
  resolveSource: sourceResolver({ readManifest: store.readManifest, readAnnotations: store.readAnnotations, getConversations })
});

const { allowsRequest, replyWithAsset } = require("./lib/public-http");

const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'");
  if (!req.url?.startsWith("/")) return send(res,400,{error:"invalid request path"});
  const url = new URL("http://localhost" + req.url);
  const apiRequest = /^\/(?:reading\/)?api(?:\/|$)/.test(url.pathname);
  if (!allowsRequest(req, apiRequest)) return send(res, 403, { error:"origin not allowed" });
  if (url.pathname === "/reading" && (req.method === "GET" || req.method === "HEAD")) {
    res.writeHead(308, { Location: "/reading/" });
    return res.end();
  }
  const p = url.pathname.startsWith("/reading/") ? url.pathname.slice("/reading".length) : url.pathname;
  let m;
  try {
    if (replyWithAsset(req, res, p)) return;
    res.setHeader("Cache-Control", "private, no-store");
    const tavilySettings = p === "/api/tavily-settings";
    if (tavilySettings || p === "/api/ai-model" || p === "/api/ai-model/test") {
      if (tavilySettings && req.method === "GET") return send(res, 200, tavilySettingsStatus());
      if (p === "/api/ai-model" && req.method === "GET") return send(res, 200, modelSettingsStatus());
      const origin = req.headers.origin;
      if (origin !== "http://" + req.headers.host && origin !== "https://" + req.headers.host) {
        return send(res, 403, { error: "请在雨室页面中修改 AI 设置。" });
      }
      if (tavilySettings && req.method === "DELETE") {
        clearTavilyKey();
        return send(res, 200, tavilySettingsStatus());
      }
      if (p === "/api/ai-model" && req.method === "DELETE") {
        clearModelSettings();
        return send(res, 200, modelSettingsStatus());
      }
      if (req.method === "POST") {
        if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
          return send(res, 415, { error: "请在雨室页面中提交 AI 设置。" });
        }
        const input = await readBody(req);
        if (tavilySettings) {
          const apiKey = typeof input?.apiKey === "string" ? input.apiKey.trim() : "";
          if (!/^[!-~]{1,1024}$/.test(apiKey)) {
            return send(res, 400, { error: "请填写你自己的 Tavily API 密钥。" });
          }
          const check = await searchTavily("Tavily API documentation", { apiKey });
          if (!check.available) {
            const messages = {
              web_search_http_401: "Tavily 没有接受这条密钥，请核对后再试。",
              web_search_http_403: "Tavily 拒绝了这条密钥，请确认它有搜索权限。",
              web_search_http_429: "Tavily 暂时限流，请稍后重试。",
              web_search_http_432: "Tavily 额度已用完，请查看账户。",
              web_search_http_433: "已达到 Tavily 按量付费上限，请查看账户。",
              web_search_timeout: "连接 Tavily 超时，请稍后重试。"
            };
            return send(res, 502, { error: messages[check.reason] || "暂时连不上 Tavily，请稍后重试。" });
          }
          saveTavilyKey(apiKey);
          return send(res, 200, tavilySettingsStatus());
        }
        const config = parseModelSettings(input);
        if (p === "/api/ai-model") {
          saveModelSettings(config);
          return send(res, 200, modelSettingsStatus());
        }
        try {
          const client = new OpenAI({
            apiKey: config.apiKey, baseURL: config.baseURL, timeout: 12000, maxRetries: 0,
            fetchOptions: { redirect: "error" }
          });
          const reply = await client.chat.completions.create({
            model: config.model,
            messages: [{ role: "user", content: "Reply with OK." }]
          });
          if (!reply?.choices?.[0]?.message) {
            return send(res, 502, { error: "服务返回的格式不兼容，请检查 API 地址和模型。" });
          }
          return send(res, 200, { ok: true });
        } catch (error) {
          const messages = {
            401: "密钥未通过验证，请检查后重试。",
            403: "服务商拒绝访问，请确认密钥有权使用这个模型。",
            404: "找不到模型或接口，请检查 API 地址和模型名称。",
            429: "服务商限流或额度不足，请检查账户后重试。"
          };
          return send(res, 502, { error: messages[error.status] || "连接失败，请检查 API 地址、模型名称和服务状态。" });
        }
      }
      return send(res, 405, { error: "不支持该操作。" });
    }
    if (p === '/api/collections' || p.startsWith('/api/collections/')) {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        const parts = p.split('/').slice(3), id = parts[0], itemId = parts[2];
        if (!id && req.method === 'GET') return send(res, 200, { collections: readingCollections.list() });
        if (!id && req.method === 'POST') return send(res, 201, { collection: readingCollections.create((await readBody(req)).name) });
        if (id && parts.length === 1) {
          if (req.method === 'GET') return send(res, 200, { collection: readingCollections.detail(id) });
          if (req.method === 'PUT') return send(res, 200, { collection: readingCollections.rename(id, (await readBody(req)).name) });
          if (req.method === 'DELETE') { readingCollections.remove(id); return send(res, 200, { ok: true }); }
        }
        if (id && parts[1] === 'items') {
          if (parts.length === 2 && req.method === 'POST') return send(res, 201, { item: readingCollections.add(id, await readBody(req)) });
          if (parts.length === 3 && req.method === 'PUT') return send(res, 200, { item: readingCollections.edit(id, itemId, (await readBody(req)).remark) });
          if (parts.length === 3 && req.method === 'DELETE') { readingCollections.removeItem(id, itemId); return send(res, 200, { ok: true }); }
        }
        return send(res, 404, { error: 'unknown collection route' });
      } catch (error) { return send(res, 400, { error: error.message }); }
    }
    if (req.method === 'PUT' && (m = p.match(/^\/api\/flo\/conversation\/([\w-]+)\/([\w-]+)\/message\/(\d+)\/highlights$/))) {
      try {
        const conversation = updateConversationHighlights(m[1], m[2], Number(m[3]), (await readBody(req)).highlights);
        readingCollections.prune();
        return send(res, 200, { conversation });
      } catch (error) { return send(res, 400, { error: error.message }); }
    }

    if (req.method === "POST" && p === "/api/flo/conversation/save") {
      const input = await readBody(req);
      let saved;
      try { saved = upsertConversation(input); }
      catch (error) {
        if (error.message === "conversation_deleted") return send(res, 409, { error: "conversation_deleted" });
        throw error;
      }
      return send(res, 200, { ok: true, conversation: saved, active: !saved.endedAt });
    }

    if (req.method === "GET" && p === "/api/companion-context") {
      return send(res, 200, await fetchCompanionContext());
    }

    if (req.method === "POST" && p === "/api/companion-handoff") {
      const input = await readBody(req);
      return send(res, 200, await requestReadingHandoff(input));
    }

    if (
  req.method === "POST" &&
  p === "/api/flo/conversation/end"
) {

  try {

    const input = await readBody(req);

    let saved;
    try { saved = saveConversation(input); }
    catch (error) {
      if (error.message === "conversation_deleted") return send(res, 409, { error: "conversation_deleted" });
      throw error;
    }

    // Saving may consolidate several visits to the same chapter into one
    // reader-facing trace. Qualification, however, is only about the session
    // the reader just ended; old dialogue must not be re-submitted as new
    // evidence merely because the display trace was merged.
    const museQualification = qualifyMuseSession(input);

    const museText = Array.isArray(input.messages)
      ? saved.messages
          .map((message) => `${message.role || "reader"}: ${message.text || message.content || ""}`)
          .join("\n")
          .trim()
      : "";
    if (museText && museQualification.ok) {
      queueReadingMemoryEvent({
        eventType: "muse",
        layer: "reading",
        perspective: "shared",
        occurredAt: saved.endedAt || saved.createdAt || new Date().toISOString(),
        content: museText,
        anchor: { bookId: saved.book, chapter: saved.chapter },
        relatedTo: `reading:${saved.book}:session:${saved.id}`,
        source: {
          project: "read-along",
          type: "conversation-session",
          eventId: saved.id,
          ref: `reading:${saved.book}`
        }
      });

      // A qualified two-sided reading session is the only conversation event
      // promoted to Self Core. It remains a candidate experience; it never
      // writes an identity conclusion directly.
      const selfCoreMuse = buildQualifiedMuseExperience(input, museText);
      if (selfCoreMuse.accepted) void appendSelfCoreExperience(selfCoreMuse.payload);

      // The main chat receives a bounded recap, never the full raw session.
      void publishReadingEvent({
        id: `muse:${saved.id}`,
        type: "qualified_muse",
        content: `与 Flo 围绕《${saved.book || "未命名书籍"}》的一次共读讨论：${museText.slice(0, 1000)}`,
        bookTitle: saved.book || "",
        chapterTitle: saved.chapterTitle || "",
        occurredAt: saved.endedAt || saved.createdAt || new Date().toISOString()
      });
    }

    return send(
      res,
      200,
      {
        ok: true,
        conversation: saved,
        museCreated: museQualification.ok,
        museReason: museQualification.ok ? null : museQualification.reason
      }
    );

  } catch (error) {

    console.error(
      "FLO CONVERSATION SAVE ERROR",
      error
    );

    return send(
      res,
      500,
      {
        error: error.message
      }
    );
  }
}

    if (
      req.method === "PUT" &&
      (m = p.match(/^\/api\/flo\/conversation\/([\w-]+)\/([\w-]+)\/message\/(\d+)$/))
    ) {
      try {
        const updated = updateConversationMessage(
          decodeURIComponent(m[1]),
          decodeURIComponent(m[2]),
          Number(m[3]),
          (await readBody(req)).text
        );
        readingCollections.prune();
        return send(res, 200, { ok: true, conversation: updated, displayOnly: true });
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
    }

    if (
      req.method === "DELETE" &&
      p.startsWith("/api/flo/conversation/")
    ) {

      try {

        const parts = p.split("/");

        const bookId = decodeURIComponent(parts[4]);
        const conversationId = decodeURIComponent(parts[5]);

        if (!bookId || !conversationId) {
          return send(
            res,
            400,
            {
              error: "bookId and conversationId are required"
            }
          );
        }

        const conversations =
          deleteConversation(
            bookId,
            conversationId
          );
        readingCollections.prune();
        readingReportCache = null;
        readingWordsCache = null;
        // A removed conversation must not remain in the short-lived handoff.
        const readingBooks = store.readState().books || {};
        if (readingBooks[bookId]?.session || !Object.values(readingBooks).some(item => item.session)) {
          const status = readingBooks[bookId]?.session ? "reading" : "close";
          void publishReadingPresence({ status, bookId, dialogue: "" });
        }

        return send(
          res,
          200,
          {
            ok: true,
            conversations
          }
        );

      } catch (error) {

        console.error(
          "FLO CONVERSATION DELETE ERROR",
          error
        );

        return send(
          res,
          500,
          {
            error: error.message
          }
        );
      }
    }

    if (
  req.method === "GET" &&
  p === "/api/flo/conversation/history"
) {

  try {

    const bookId =
      url.searchParams.get("bookId");

    if (!bookId) {

      return send(
        res,
        400,
        {
          error: "bookId is required"
        }
      );

    }

    const {
      getConversations
    } = require("./lib/flo-conversation-history");

    const conversations =
      getConversations(bookId);

    console.log(
      "FLO CONVERSATION HISTORY LOADED",
      {
        bookId,
        count: conversations.length
      }
    );

    return send(
      res,
      200,
      {
        ok: true,
        bookId,
        conversations
      }
    );

  } catch (error) {

    console.error(
      "FLO CONVERSATION HISTORY LOAD ERROR",
      error
    );

    return send(
      res,
      500,
      {
        error: error.message
      }
    );

  }
}


    if (
  req.method === "POST" &&
  p === "/api/chat"
) {

  try {
      const input = await readBody(req);
      if (!modelConfig().configured) {
        return send(res, 503, { error: "请先到书架的「AI 接入」配置自己的模型，再发送消息。" });
      }

      const chatBookId = String(input.readingContext?.currentBook || "");
      const chatSession = chatBookId ? store.readState().books?.[chatBookId]?.session : null;
      const companionContext = await fetchCompanionContext();
      if (companionContext.available && Array.isArray(companionContext.recentEvents)) {
        companionContext.recentEvents = filterDeletedCompanionEvents(companionContext.recentEvents, READING_MEMORY_FILE);
      }
      const readingContext = {
        ...(input.readingContext || {}),
        companionContext: companionContext.available === true ? companionContext : null
      };

      // Only a user-selected search can ask the model to build an external query.
      const webRequested = input.webLookup === true;
      const webConfigured = webRequested && tavilySettingsStatus().configured;
      const webIntent = webConfigured ? await decideWebResearch({
        userMessage: input.userMessage,
        readingContext,
        recentMessages: input.recentMessages,
        forceLookup: true
      }) : { lookup: false, reason: webRequested ? "not_configured" : "not_requested" };
      const webResearch = webIntent.lookup
        ? await searchTavily(webIntent.query)
        : { available: false, reason: webIntent.reason || "not_requested", sources: [] };

      const runtimeResult =
  await runConversationRuntime({
    ...input,

    webResearch,

    readingContext,

    readingMemory: await recallReadingMemoryAsync({
      userMessage: input.userMessage,
      readingContext,
      filePath: READING_MEMORY_FILE,
      limit: 3
    }),

    selfCoreContext:
      await fetchSelfCoreContext({
        profile: profileForMessage(input.userMessage)
      }),

    selfModel:
      legacySelfModel()
  });

      // Page whispers are deliberately private until Flo has produced a real
      // reply while sharing their page. This is intentionally after the
      // runtime call: failed requests and unopened invitations leave no
      // misleading "read" heart behind.
      if (
        runtimeResult.responded !== false &&
        String(runtimeResult.text || "").trim()
      ) {
        const whisperIds = Array.isArray(readingContext.chapterNotes)
          ? readingContext.chapterNotes
              .filter(note => note && note.forFlo === true && note.floOfferedAt && !note.floReadAt)
              .map(note => note.id)
          : [];

        markNotesRead(
          String(readingContext.currentBook || ""),
          whisperIds
        );
      }

      // A live reading conversation is short-term shared presence, not a
      // Self Core claim. Keep only a bounded recap so main chat can naturally
      // understand references such as “像我们刚刚读到的那样”.
      const earlierTurns = Array.isArray(input.recentMessages) ? input.recentMessages.slice(-5) : [];
      // The browser already includes this user turn in recentMessages. Do not
      // repeat it; pass only a few exact utterances, not a machine recap.
      if (earlierTurns.at(-1)?.role === "user" && earlierTurns.at(-1)?.text === input.userMessage) earlierTurns.pop();
      const recentDialogue = [
        ...earlierTurns.slice(-2),
        { role: "user", text: input.userMessage },
        { role: "assistant", text: runtimeResult.text }
      ]
        .map(message => `${message.role === "assistant" ? "Flo" : "用户"}：${String(message.text || message.content || "").trim().slice(0, 700)}`)
        .filter(line => !/：\s*$/.test(line))
        .join("\n")
        .slice(-1800);
      // Complete the short-lived handoff before the reader sees the reply and
      // can immediately continue in main chat. The bridge has a 900ms limit.
      const currentSession = chatBookId ? store.readState().books?.[chatBookId]?.session : null;
      if (chatSession && currentSession?.openedAt === chatSession.openedAt) await publishReadingPresence({
        status: "chatting",
        bookId: readingContext.currentBook || "",
        bookTitle: readingContext.currentBookTitle || "",
        chapter: readingContext.currentChapter,
        chapterTitle: readingContext.currentChapterTitle || "",
        page: readingContext.currentPage,
        excerpt: String(readingContext.pageText || "").slice(0, 520),
        dialogue: recentDialogue
      });

      return send(
        res,
        200,
        {
          text:
            runtimeResult.text,

          model:
            runtimeResult.model,

          responded:
            runtimeResult.responded,

          pipeline: {
            decision:
              runtimeResult.pipeline.decision,

            understanding:
              runtimeResult.pipeline.understanding,

            plan:
              runtimeResult.pipeline.plan,

            selfCore: runtimeResult.pipeline.context?.selfCoreContext
              ? {
                  available: runtimeResult.pipeline.context.selfCoreContext.available === true,
                  revisionId: runtimeResult.pipeline.context.selfCoreContext.revisionId || null,
                  profile: runtimeResult.pipeline.context.selfCoreContext.profile || null,
                  authority: "self-core-read-only"
                }
              : { available: false, revisionId: null, profile: null, authority: "self-core-read-only" }
          },

          webResearch: {
            requested: webRequested,
            available: webResearch.available === true,
            reason: String(webResearch.reason || "").slice(0, 120) || null,
            sources: Array.isArray(webResearch.sources)
              ? webResearch.sources.map(({ title, url }) => ({ title, url }))
              : []
          },

          companionContext: {
            available: companionContext.available === true,
            hasIntent: Boolean(companionContext.intent),
            eventCount: Array.isArray(companionContext.recentEvents) ? companionContext.recentEvents.length : 0
          }
        }
      );

    } catch (error) {

      console.error(
        "FLO CHAT ERROR",
        error
      );

      return send(
        res,
        error.status || 500,
        {
          error:
            error.message
        }
      );

    }

}

      const book =
        url.searchParams.get("book");
      if (
        req.method === "GET" &&
        p === "/api/flo/decide"
      ) {


      const chapter =
        Number(
          url.searchParams.get("chapter")
        );

      const page =
        Number(
          url.searchParams.get("page")
        );

      const duration =
 Number(
  url.searchParams.get("duration")
 ) || 0;
      const seqStart = Number(url.searchParams.get("seqStart"));
      const seqEnd = Number(url.searchParams.get("seqEnd"));

  console.log(
    "FLO API INPUT",
    {
      book,
      chapter,
      page,
      duration
    }
  );

const currentEvent = {
  type: "dwell",
  book,
  chapter,
  page,
  duration
};

const readingContext =
  buildReadingContext(
    currentEvent
  );

const state = store.readState();
const bs = store.bookState(state, book);
const now = Date.now();
const floInterestSec = floInterestSecOf(state);
const insight = analyzeReading({ currentEvent, readingContext, floInterestSec });
let floInterestCandidate = null;
let floInterestKey = null;

if (insight.type === "deep_stay" && Number.isInteger(seqStart) && Number.isInteger(seqEnd)) {
  const interestKey = `${chapter}:${page}:${seqStart}-${seqEnd}`;
  floInterestKey = interestKey;
  const prior = rememberedInterest(bs, interestKey);
  if (prior) {
    floInterestCandidate = prior.candidate || null;
  } else {
    const passage = readingPassage(book, chapter, seqStart, seqEnd);
    const outcome = await evaluateFloReadingInterest({
      passage,
      anchor: { book, chapter, page },
      selfCoreContext: peekSelfCoreContext("brief")
    });
    rememberInterest(bs, interestKey, outcome);
    store.writeState(state);
    floInterestCandidate = outcome.candidate || null;
  }
}
const floResult = runFlo({
  currentEvent,
  readingContext,
  selfCoreContext: peekSelfCoreContext("brief"),
  floInterestSec,
  floInterestCandidate,
  lastInviteAt: bs.lastFloInviteAt || null,
  now,
  selfModel: legacySelfModel()
});

applySameAnchorInviteGate(floResult, bs, currentEvent, now);

if (floResult.decision.speak === true) {
  bs.lastFloInviteAt = new Date(now).toISOString();
}
store.writeState(state);

// Warm only the reviewed-context cache; never make the reader wait for it.
void fetchSelfCoreContext({ profile: "brief" });

      return send(
        res,
        200,
        {
          ...floResult.decision,
          readingInterest: {
            available: Boolean(floInterestCandidate),
            key: floInterestCandidate ? floInterestKey : null,
            reason: floInterestCandidate ? floInterestCandidate.reason : null
          }
        }
      );

    }
    if (req.method === "POST" && p === "/api/flo/attention") {
      const input = await readBody(req);
      const book = String(input.bookId || "");
      const chapter = Number(input.chapter);
      const page = Number(input.page);
      const duration = Math.max(0, Math.min(3600, Number(input.duration) || 0));
      const seqStart = Number(input.seqStart);
      const seqEnd = Number(input.seqEnd);
      const manifest = store.readManifest(book);
      if (!manifest || !Number.isInteger(chapter) || !Number.isInteger(page)) {
        return send(res, 400, { error: "reading attention anchor is invalid" });
      }
      const state = store.readState();
      const bs = store.bookState(state, book);
      const now = Date.now();
      const floInterestSec = floInterestSecOf(state);
      const floUnitInterestSec = floUnitInterestSecOf(state);
      const unitDuration = recordNearbyReadingAttention(bs, { ...input, chapter, page, duration }, now);
      const currentEvent = { type: "reading_unit", book, chapter, page, duration, unitDuration };
      const readingContext = buildReadingContext(currentEvent);
      const insight = analyzeReading({ currentEvent, readingContext, floInterestSec, floUnitInterestSec });
      let floInterestCandidate = null;
      let floInterestKey = null;
      if (insight.type === "deep_stay" && unitDuration >= floUnitInterestSec && Number.isInteger(seqStart) && Number.isInteger(seqEnd)) {
        const bucket = Math.floor(unitDuration / floUnitInterestSec);
        const interestKey = `unit:${chapter}:${page}:${bucket}:${seqStart}-${seqEnd}`;
        floInterestKey = interestKey;
        const prior = rememberedInterest(bs, interestKey);
        if (prior) {
          floInterestCandidate = prior.candidate || null;
        } else {
          const outcome = await evaluateFloReadingInterest({
            passage: readingPassage(book, chapter, seqStart, seqEnd),
            anchor: { book, chapter, page },
            selfCoreContext: peekSelfCoreContext("brief")
          });
          rememberInterest(bs, interestKey, outcome);
          floInterestCandidate = outcome.candidate || null;
        }
      }
      const floResult = runFlo({
        currentEvent,
        readingContext,
        selfCoreContext: peekSelfCoreContext("brief"),
        floInterestSec,
        floUnitInterestSec,
        floInterestCandidate,
        lastInviteAt: bs.lastFloInviteAt || null,
        now,
        selfModel: legacySelfModel()
      });
      applyReadingSessionDwellGate(floResult, input.sessionElapsedSec, state);
      applySameAnchorInviteGate(floResult, bs, currentEvent, now);
      if (floResult.decision.speak === true) bs.lastFloInviteAt = new Date(now).toISOString();
      store.writeState(state);
      void fetchSelfCoreContext({ profile: "brief" });
      return send(res, 200, {
        ...floResult.decision,
        unitDuration,
        readingInterest: {
          available: Boolean(floInterestCandidate),
          key: floInterestCandidate ? floInterestKey : null,
          reason: floInterestCandidate ? floInterestCandidate.reason : null
        }
      });
    }

    if (req.method === "POST" && p === "/api/flo/reader-signal") {
      const input = await readBody(req);
      const book = String(input.bookId || "");
      const chapter = Number(input.chapter);
      const page = Number(input.page);
      const seqStart = Number(input.seqStart);
      const seqEnd = Number(input.seqEnd);
      const signal = String(input.signal || "").trim().slice(0, 1600);
      if (!store.readManifest(book) || !Number.isInteger(chapter) || !Number.isInteger(page) || !signal) {
        return send(res, 400, { error: "reader signal is invalid" });
      }
      const state = store.readState();
      const bs = store.bookState(state, book);
      const now = Date.now();
      const floInterestSec = floInterestSecOf(state);
      const currentEvent = { type: "reader_signal", book, chapter, page, duration: floInterestSec };
      const interestKey = `reader:${String(input.kind || "annotation").slice(0, 40)}:${String(input.eventId || "").slice(0, 120)}`;
      const prior = rememberedInterest(bs, interestKey);
      let floInterestCandidate = prior?.candidate || null;
      if (!prior && Number.isInteger(seqStart) && Number.isInteger(seqEnd)) {
        const outcome = await evaluateFloReadingInterest({
          passage: readingPassage(book, chapter, seqStart, seqEnd),
          anchor: { book, chapter, page },
          readerSignal: signal,
          selfCoreContext: peekSelfCoreContext("brief")
        });
        rememberInterest(bs, interestKey, outcome);
        floInterestCandidate = outcome.candidate || null;
      }
      const floResult = runFlo({
        currentEvent,
        readingContext: buildReadingContext(currentEvent),
        selfCoreContext: peekSelfCoreContext("brief"),
        floInterestSec,
        floInterestCandidate,
        lastInviteAt: bs.lastFloInviteAt || null,
        now,
        selfModel: legacySelfModel()
      });
      applyReadingSessionDwellGate(floResult, input.sessionElapsedSec, state);
      applySameAnchorInviteGate(floResult, bs, currentEvent, now);
      if (floResult.decision.speak === true) bs.lastFloInviteAt = new Date(now).toISOString();
      store.writeState(state);
      return send(res, 200, {
        ...floResult.decision,
        readingInterest: {
          available: Boolean(floInterestCandidate),
          key: floInterestCandidate ? interestKey : null,
          reason: floInterestCandidate ? floInterestCandidate.reason : null
        }
      });
    }

    if (req.method === "GET" && p === "/api/books") {
      const state = store.readState();
      const books = store.listBookIds().map((bookId) => {
        const manifest = store.readManifest(bookId);
        const bs = store.bookState(state, bookId);
        return {
          bookId,
          title: manifest.title,
          author: manifest.author,
          chapterCount: manifest.chapterCount,
          totalChars: manifest.totalChars,
          progressPct: pct(bs, manifest),
          lastOpenedAt: bs.lastOpenedAt,
          lastPos: bs.lastPos,
          readingChapter: bs.lastPos && manifest.chapters[bs.lastPos.chapter] ? manifest.chapters[bs.lastPos.chapter].title : "",
          totalReadMs: bs.totalReadMs || 0,
          hasCover: Boolean(manifest.coverExt),
          annotationCount: store.readAnnotations(bookId).length,
        };
      });
      return send(res, 200, { books });
    }

    if (req.method === "GET" && p === "/api/reading-words") {
      res.setHeader("Cache-Control", "private, no-store");
      if (readingWordsCache && Date.now() - readingWordsCache.at < 30000) return send(res, 200, readingWordsCache.words);
      const ids = store.listBookIds();
      const words = buildReadingWordCloud({bookIds:ids,books:ids.map(bookId=>store.readManifest(bookId)),
        annotations:ids.flatMap(bookId => store.readAnnotations(bookId).map(item => ({...item,bookId}))),
        notes:loadNotes(),traces:ids.flatMap(bookId => getConversations(bookId))});
      readingWordsCache = {at:Date.now(),words};
      return send(res, 200, words);
    }

    if (req.method === "GET" && p === "/api/reading-report") {
      res.setHeader("Cache-Control", "private, no-store");
      if (readingReportCache && Date.now() - readingReportCache.at < 10000) return send(res, 200, readingReportCache.report);
      const state = store.readState();
      const books = store.listBookIds().map(bookId => {
        const manifest = store.readManifest(bookId), bs = store.bookState(state, bookId);
        return {bookId,title:manifest.title,author:manifest.author,hasCover:Boolean(manifest.coverExt),
          progressPct:pct(bs,manifest),lastOpenedAt:bs.lastOpenedAt,lastPos:bs.lastPos,totalReadMs:bs.totalReadMs || 0};
      });
      const ids = books.map(book => book.bookId);
      const report = readingRecords.buildReport({books,events:loadReadingEvents(Number.MAX_SAFE_INTEGER),
        annotations:ids.flatMap(bookId => store.readAnnotations(bookId).map(item => ({...item,bookId}))),
        bookmarks:ids.flatMap(bookId => store.readBookmarks(bookId).map(item => ({...item,bookId}))),
        notes:loadNotes(),traces:ids.flatMap(bookId => getConversations(bookId)),
        status:readingRecords.readStatus(READING_STATUS_FILE)});
      readingReportCache = {at:Date.now(),report};
      return send(res, 200, report);
    }

    if (req.method === "POST" && (m = p.match(/^\/api\/book\/([\w-]+)\/reading-status$/))) {
      if (!store.readManifest(m[1])) return send(res,404,{error:"unknown book"});
      const body = await readBody(req);
      if (!["finish","reopen","undo"].includes(body.action)) return send(res,400,{error:"invalid reading status action"});
      readingRecords.updateStatus(READING_STATUS_FILE,m[1],body.action);
      readingReportCache = null;
      return send(res,200,{ok:true});
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/book\/([\w-]+)$/))) {
      const manifest = store.readManifest(m[1]);
      if (!manifest) return send(res, 404, { error: "unknown book" });
      const state = store.readState();
      const bs = store.bookState(state, m[1]);
      return send(res, 200, { manifest, progressPct: pct(bs, manifest), lastPos: bs.lastPos, lastOpenedAt: bs.lastOpenedAt, totalReadMs: bs.totalReadMs || 0 });
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/book\/([\w-]+)\/chapter\/(\d+)$/))) {
      const chapter = store.readChapter(m[1], m[2]);
      if (!chapter) return send(res, 404, { error: "unknown chapter" });
      return send(res, 200, chapter);
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/cover\/([\w-]+)$/))) {
      const manifest = store.readManifest(m[1]);
      if (!manifest || !manifest.coverExt) return send(res, 404, { error: "no cover" });
      const file = path.join(store.bookDir(m[1]), `cover${manifest.coverExt}`);
      const type = manifest.coverExt === ".png" ? "image/png" : "image/jpeg";
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "private, no-store" });
      return fs.createReadStream(file).pipe(res);
    }

    if (req.method === "POST" && p === "/api/import") {
      // 前端上传：文件二进制作请求体，文件名走查询参数（免 multipart）
      try {
        const filename = decodeURIComponent(url.searchParams.get("filename") || "");
        const ext = path.extname(filename).toLowerCase();
        if (![".epub", ".txt"].includes(ext)) return send(res, 400, { error: "只支持 .epub 和 .txt" });
        const buffer = await readRawBody(req, IMPORT_MAX_BYTES);
        if (!buffer.length) return send(res, 400, { error: "empty file" });
        const parsed = ext === ".epub"
          ? parseEpub(buffer)
          : parseTxt(buffer, { fallbackTitle: path.basename(filename, ext) });
        const book = importParsed(parsed, {
          bookId: url.searchParams.get("id") || undefined,
          sourceFile: filename,
          allowOverwrite: false,
        });
        return send(res, 200, { ok: true, book });
      } catch (error) {
        return send(res, error.status || 400, { error: String(error?.message || error) });
      }
    }

    if (req.method === "GET" && p === "/api/settings") {
      const state = store.readState();
      return send(res, 200, {
        dwellSec: Math.round(dwellMsOf(state) / 1000),
        min: DWELL_MIN_S,
        max: DWELL_MAX_S,
        floInterestSec: floInterestSecOf(state),
        floInterestMinSec: FLO_INTEREST_MIN_S,
        floInterestMaxSec: FLO_INTEREST_MAX_S,
        floUnitInterestSec: floUnitInterestSecOf(state),
        floUnitInterestMinSec: FLO_UNIT_INTEREST_MIN_S,
        floUnitInterestMaxSec: FLO_UNIT_INTEREST_MAX_S,
        settingsUpdatedAt: state.settingsUpdatedAt || null
      });
    }

    if (req.method === "GET" && p === "/api/identity") {
      const state = store.readState();
      const identity = state.identity || {};
      return send(res, 200, {
        identity: {
          human: { name: String(identity.human?.name || "我"), avatar: String(identity.human?.avatar || "我") },
          ai: { name: String(identity.ai?.name || "共读伙伴"), avatar: String(identity.ai?.avatar || "💙") },
          companionProfile: String(identity.companionProfile || "").slice(0, 1800)
        },
        identityUpdatedAt: state.identityUpdatedAt || null
      });
    }

    if (req.method === "POST" && p === "/api/identity") {
      const body = await readBody(req);
      const clean = (value, fallback, max) => {
        const text = String(value == null ? "" : value).trim().slice(0, max);
        return text || fallback;
      };
      const identity = {
        human: { name: clean(body.human?.name, "我", 24), avatar: clean(body.human?.avatar, "我", 4) },
        ai: { name: clean(body.ai?.name, "共读伙伴", 24), avatar: clean(body.ai?.avatar, "💙", 4) },
        companionProfile: clean(body.companionProfile, "", 1800)
      };
      const state = store.readState();
      state.identity = identity;
      state.identityUpdatedAt = new Date().toISOString();
      store.writeState(state);
      return send(res, 200, { ok: true, identity, identityUpdatedAt: state.identityUpdatedAt });
    }

    if (req.method === "POST" && p === "/api/settings") {
      const body = await readBody(req);
      const hasDwell = body.dwellSec != null;
      const hasInterest = body.floInterestSec != null;
      const hasUnitInterest = body.floUnitInterestSec != null;
      const sec = Number(body.dwellSec);
      const interestSec = Number(body.floInterestSec);
      const unitInterestSec = Number(body.floUnitInterestSec);
      if (!hasDwell && !hasInterest && !hasUnitInterest) return send(res, 400, { error: "no settings supplied" });
      if (hasDwell && (!Number.isInteger(sec) || sec < DWELL_MIN_S || sec > DWELL_MAX_S)) {
        return send(res, 400, { error: `dwellSec 需为 ${DWELL_MIN_S}-${DWELL_MAX_S} 的整数` });
      }
      if (hasInterest && (!Number.isInteger(interestSec) || interestSec < FLO_INTEREST_MIN_S || interestSec > FLO_INTEREST_MAX_S)) {
        return send(res, 400, { error: `floInterestSec 需为 ${FLO_INTEREST_MIN_S}-${FLO_INTEREST_MAX_S} 的整数` });
      }
      if (hasUnitInterest && (!Number.isInteger(unitInterestSec) || unitInterestSec < FLO_UNIT_INTEREST_MIN_S || unitInterestSec > FLO_UNIT_INTEREST_MAX_S)) {
        return send(res, 400, { error: `floUnitInterestSec 需为 ${FLO_UNIT_INTEREST_MIN_S}-${FLO_UNIT_INTEREST_MAX_S} 的整数` });
      }
      const state = store.readState();
      state.settings = Object.assign({}, state.settings,
        hasDwell ? { dwellMs: sec * 1000 } : {},
        hasInterest ? { floInterestSec: interestSec } : {},
        hasUnitInterest ? { floUnitInterestSec: unitInterestSec } : {}
      );
      state.settingsUpdatedAt = new Date().toISOString();
      store.writeState(state);
      return send(res, 200, { ok: true, dwellSec: Math.round(dwellMsOf(state) / 1000), floInterestSec: floInterestSecOf(state), floUnitInterestSec: floUnitInterestSecOf(state), settingsUpdatedAt: state.settingsUpdatedAt });
    }

    if (req.method === "POST" && p === "/api/beat") {
      const out = handleBeat(await readBody(req));
      return send(res, out.status, out.json);
    }

    if (req.method === "POST" && p === "/api/flo-memory") {
       const out = saveFloMemory(await readBody(req));
       return send(res, out.status, out.json);
    }

   if (
  req.method === "DELETE" &&
  (m = p.match(/^\/api\/flo-memory\/([\w-]+)$/))
) {

  const deleted =
    deleteMemory(m[1]);

  return send(
    res,
    200,
    {
      ok: deleted,
      deleted
    }
  );

}

if (req.method === "POST" && p === "/api/bookmarks") {
  const out = createBookmark(await readBody(req));
  return send(res, out.status, out.json);
    }

    if (req.method === "GET" && p === "/api/self-core/status") {
      const profile = profileForMessage(url.searchParams.get("q") || "");
      const context = await fetchSelfCoreContext({ profile });
      return send(res, 200, {
        available: context.available === true,
        authority: "self-core-read-only",
        profile,
        revisionId: context.revisionId || null,
        reason: context.available === true ? null : context.reason || "unavailable"
      });
    }

    if (
      req.method === "GET" &&
  (m = p.match(/^\/api\/flo-memory\/([\w-]+)$/))
) {
  return send(
    res,
    200,
    {
      memories: store.readFloMemory(m[1])
    }
  );
}

if (req.method === "GET" && (m = p.match(/^\/api\/bookmarks\/([\w-]+)$/))) {
  return send(
    res,
    200,
    {
      bookmarks: store.readBookmarks(m[1])
    }
  );
}

    // ── Flo Notes ───────────────────────────────────────────────

    if (
      req.method === "GET" &&
      (m = p.match(/^\/api\/flo\/notes\/([\w-]+)$/))
    ) {
      return send(
        res,
        200,
        {
          notes: loadNotes(m[1])
        }
      );
    }

    if (
      req.method === "POST" &&
      p === "/api/flo/notes"
    ) {
      try {
        const note = await readBody(req);

        const saved =
          appendNote(note);

        // A note without an explicit invitation belongs only to the reader.
        // Do not quietly feed a private aside into Flo, Reader Memory, or
        // Self Core. A page whisper becomes visible only in a later, real
        // same-page conversation.

        return send(
          res,
          200,
          {
            ok: true,
            note: saved
          }
        );
      } catch (error) {
        return send(
          res,
          400,
          {
            error: error.message
          }
        );
      }
    }

    if (
      req.method === "PUT" &&
      (m = p.match(/^\/api\/flo\/notes\/([\w-]+)\/([\w-]+)$/))
    ) {
      try {
        const patch = await readBody(req);

        const updated =
          updateNote(
            m[1],
            m[2],
            patch
          );

        if (!updated) {
          return send(
            res,
            404,
            {
              error: "unknown note"
            }
          );
        }

        return send(
          res,
          200,
          {
            ok: true,
            note: updated
          }
        );
      } catch (error) {
        return send(
          res,
          400,
          {
            error: error.message
          }
        );
      }
    }

    if (
      req.method === "POST" &&
      (m = p.match(/^\/api\/flo\/notes\/([\w-]+)\/([\w-]+)\/offer$/))
    ) {
      const offered = markNoteOffered(m[1], m[2]);
      if (!offered) {
        return send(res, 404, { error: "unknown page whisper" });
      }
      return send(res, 200, { ok: true, note: offered });
    }

    if (
      req.method === "DELETE" &&
      (m = p.match(/^\/api\/flo\/notes\/([\w-]+)\/([\w-]+)$/))
    ) {
      const removed =
        deleteNote(
          m[1],
          m[2]
        );

      if (!removed) {
        return send(
          res,
          404,
          {
            error: "unknown note"
          }
        );
      }

      return send(
        res,
        200,
        {
          ok: true,
          note: removed
        }
      );
    }

    // ── Annotations ────────────────────────────────────────────

    if (req.method === "GET" && (m = p.match(/^\/api\/annotations\/([\w-]+)$/))) {
      return send(res, 200, { annotations: store.readAnnotations(m[1]) });
    }

    if (req.method === "POST" && p === "/api/annotations") {
      const body = await readBody(req);
      const out = createAnnotation(body, { gate: false });
      if (out.status === 200 && out.json?.annotation) {
        const annotation = out.json.annotation;
        const comment = annotation.comments?.map((item) => item.text).join(" ") || "";
        queueReadingMemoryEvent({
          eventType: "reading_trace",
          layer: "trace",
          perspective: "user",
          occurredAt: annotation.createdAt,
          content: `用户在共读《${body.bookId}》时标记了这段文字：${annotation.quote}${comment ? `；并留下想法：${comment}` : ""}`,
          anchor: {
            bookId: body.bookId,
            chapter: body.chapter,
            start: { seq: annotation.segments?.[0]?.seq ?? annotation.seq, offset: annotation.startOff },
            end: { seq: annotation.segments?.at(-1)?.seq ?? annotation.seq, offset: annotation.endOff },
            exact: annotation.quote,
            prefix: annotation.selector?.prefix,
            suffix: annotation.selector?.suffix
          },
          relatedTo: `reading:${body.bookId}:annotation:${annotation.id}`,
          source: {
            project: "read-along",
            type: "user-annotation",
            eventId: annotation.id,
            ref: `reading:${body.bookId}`
          }
        });
        void appendSelfCoreExperience({
          eventType: "reading_response",
          occurredAt: annotation.createdAt,
          perspective: "user",
          epistemic: "user_report",
          content: `用户在共读《${body.bookId}》时标记了这段文字：${annotation.quote}${comment ? `；并留下想法：${comment}` : ""}`,
          context: "user_reading_annotation",
          relatedTo: `reading:${body.bookId}:annotation:${annotation.id}`,
          source: {
            project: "read-along",
            type: "user-annotation",
            eventId: annotation.id,
            ref: `reading:${body.bookId}`
          }
        });
      }
      return send(res, out.status, out.json);
    }

    if (req.method === "POST" && p === "/api/flo/trace") {
      const input = await readBody(req);
      const bookId = String(input.bookId || "");
      const chapter = Number(input.chapter);
      const page = Number(input.page);
      const seqStart = Number(input.seqStart);
      const seqEnd = Number(input.seqEnd);
      const interestKey = String(input.interestKey || "");
      const state = store.readState();
      const bs = store.bookState(state, bookId);
      const prior = rememberedInterest(bs, interestKey);
      if (!prior?.candidate || prior.candidate.anchor?.book !== bookId || Number(prior.candidate.anchor?.chapter) !== chapter || Number(prior.candidate.anchor?.page) !== page) {
        return send(res, 409, { error: "flo_trace_interest_not_available" });
      }
      if (prior.traceAnnotationId) {
        const annotation = store.readAnnotations(bookId).find((item) => item.id === prior.traceAnnotationId) || null;
        return send(res, 200, { ok: true, existing: true, annotation });
      }
      const passage = readingPassage(bookId, chapter, seqStart, seqEnd);
      const trace = await generateFloReadingTrace({ passage, interest: prior.candidate });
      if (!trace.ok) return send(res, 422, { error: `flo_trace_${trace.reason}` });
      const body = {
        bookId,
        chapter,
        quote: trace.quote,
        comment: trace.comment,
        author: "ai",
        traceProof: { source: prior.candidate.source, reason: prior.candidate.reason, confidence: trace.confidence }
      };
      const qualification = qualifyFloTrace(body);
      if (!qualification.ok) return send(res, 422, { error: `flo_trace_${qualification.reason}` });
      const out = createAnnotation(body, { gate: true });
      if (out.status === 200 && out.json?.annotation) {
        recordFloTraceMemory(out.json.annotation, body);
        bs.floInterestChecks[interestKey].traceAnnotationId = out.json.annotation.id;
        store.writeState(state);
      }
      return send(res, out.status, out.json);
    }

    if (req.method === "POST" && p === "/api/annotate") {
      const body = await readBody(req);
      const qualification = qualifyFloTrace(body);
      if (!qualification.ok) return send(res, 422, { error: `flo_trace_${qualification.reason}` });
      body.author = "ai";
      const out = createAnnotation(body, { gate: true });
      if (out.status === 200 && out.json?.annotation) {
        const annotation = out.json.annotation;
        const comment = annotation.comments?.map((item) => item.text).join(" ") || "";
        queueReadingMemoryEvent({
          eventType: "reading_trace",
          layer: "trace",
          perspective: "flo",
          occurredAt: annotation.createdAt,
          content: `我在共读《${body.bookId}》时停在这段文字上：${annotation.quote}${comment ? `；我想说：${comment}` : ""}`,
          anchor: {
            bookId: body.bookId,
            chapter: body.chapter,
            start: { seq: annotation.segments?.[0]?.seq ?? annotation.seq, offset: annotation.startOff },
            end: { seq: annotation.segments?.at(-1)?.seq ?? annotation.seq, offset: annotation.endOff },
            exact: annotation.quote,
            prefix: annotation.selector?.prefix,
            suffix: annotation.selector?.suffix
          },
          relatedTo: `reading:${body.bookId}:annotation:${annotation.id}`,
          source: {
            project: "read-along",
            type: "flo-annotation",
            eventId: annotation.id,
            ref: `reading:${body.bookId}`
          }
        });
        void appendSelfCoreExperience({
          eventType: "reading_response",
          occurredAt: annotation.createdAt,
          perspective: "flo",
          epistemic: "self_report",
          content: `我在共读《${body.bookId}》时停在这段文字上：${annotation.quote}${comment ? `；我想说：${comment}` : ""}`,
          context: "flo_reading_annotation",
          relatedTo: `reading:${body.bookId}:annotation:${annotation.id}`,
          source: {
            project: "read-along",
            type: "flo-annotation",
            eventId: annotation.id,
            ref: `reading:${body.bookId}`
          }
        });
      }
      return send(res, out.status, out.json);
    }

if (req.method === "POST" && (m = p.match(/^\/api\/annotations\/([\w-]+)\/([\w-]+)\/comment$/))) {

  const out = addComment(
    m[1],
    m[2],
    await readBody(req)
  );

  return send(
    res,
    out.status,
    out.json
  );
}

if (
  req.method === "PUT" &&
  (m = p.match(/^\/api\/annotations\/([\w-]+)\/([\w-]+)\/comment\/([\w-]+)$/))
) {

  const out =
    editComment(
      m[1],
      m[2],
      m[3],
      await readBody(req)
    );

  return send(
    res,
    out.status,
    out.json
  );
}

if (
  req.method === "DELETE" &&
  (m = p.match(/^\/api\/annotations\/([\w-]+)\/([\w-]+)\/comment\/([\w-]+)$/))
) {

  const out =
    deleteComment(
      m[1],
      m[2],
      m[3]
    );

  return send(
    res,
    out.status,
    out.json
  );
}

if (
  req.method === "DELETE" &&
  (m = p.match(/^\/api\/annotations\/([\w-]+)\/([\w-]+)$/))
) {

  const out =
    deleteAnnotation(
      m[1],
      m[2]
    );

  return send(
    res,
    out.status,
    out.json
  );
}
    if (req.method === "DELETE" && (m = p.match(/^\/api\/bookmarks\/([\w-]+)\/([\w-]+)$/))) {
      const out = deleteBookmark(m[1], m[2]);
      return send(res, out.status, out.json);
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/gate\/([\w-]+)$/))) {
      const out = gateInfo(m[1]);
      return send(res, out.status, out.json);
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/gate\/([\w-]+)\/text$/))) {
      const out = gateText(m[1], url.searchParams.get("from"), url.searchParams.get("to"));
      return send(res, out.status, out.json);
    }

    if (req.method === "GET" && (m = p.match(/^\/api\/gate\/([\w-]+)\/search$/))) {
      const out = gateSearch(m[1], url.searchParams.get("q"));
      return send(res, out.status, out.json);
    }

    if (req.method === "GET" && p === "/health") {
      return send(res, 200, {
        ok: true,
        pushEnabled: PUSH_ENABLED,
        selfCoreAuthority: Boolean(process.env.SELF_CORE_URL),
        legacyPersonalityEnabled: LEGACY_PERSONALITY_ENABLED,
        webResearchConfigured: tavilySettingsStatus().configured
      });
    }

    if (req.method === "GET" && p === "/api/search") {
      const query = url.searchParams.get("q");
      if (!String(query || "").trim()) return send(res, 400, { error: "q required" });
      return send(res, 200, { query: String(query).trim(), hits: searchLibrary(query, url.searchParams.get("bookId") || null) });
    }

    return send(res, 404, { error: "not found" });
  } catch (error) {
    return send(res, error.status || 500, { error: String(error?.message || error) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[reading] listening on ${HOST}:${server.address().port} pushEnabled=${PUSH_ENABLED} dwell=${DWELL_MS}ms idle=${IDLE_CLOSE_MS}ms`);
});
