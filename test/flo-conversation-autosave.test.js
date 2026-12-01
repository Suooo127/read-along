const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("active conversation upserts and final save closes the same session", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flo-conversation-autosave-"));
  const old = process.env.FLO_CONVERSATION_DIR;
  process.env.FLO_CONVERSATION_DIR = dir;
  const modulePath = require.resolve("../lib/flo-conversation-history");
  delete require.cache[modulePath];
  const { upsertConversation, saveConversation, getConversations } = require("../lib/flo-conversation-history");
  const active = { id: "s-1", book: "book-a", chapter: 34, createdAt: 1, messages: [{ role: "user", text: "奥德赛" }] };
  const draft = upsertConversation(active);
  assert.equal(draft.endedAt, null);
  upsertConversation({ ...active, messages: [...active.messages, { role: "assistant", text: "我也想到奥德赛。" }] });
  assert.equal(getConversations("book-a").length, 1);
  const closed = saveConversation({ ...active, endedAt: 2, messages: [{ role: "user", text: "奥德赛" }, { role: "assistant", text: "我也想到奥德赛。" }] });
  assert.equal(closed.endedAt, 2);
  assert.equal(getConversations("book-a").length, 1);
  assert.equal(getConversations("book-a")[0].messages.length, 2);
  if (old === undefined) delete process.env.FLO_CONVERSATION_DIR;
  else process.env.FLO_CONVERSATION_DIR = old;
  delete require.cache[modulePath];
});

test("a display correction preserves the original conversation text", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flo-conversation-correction-"));
  const old = process.env.FLO_CONVERSATION_DIR;
  process.env.FLO_CONVERSATION_DIR = dir;
  const modulePath = require.resolve("../lib/flo-conversation-history");
  delete require.cache[modulePath];
  const { saveConversation, updateConversationMessage, getConversations } = require("../lib/flo-conversation-history");
  saveConversation({
    id: "s-correct", book: "book-a", messages: [
      { role: "assistant", text: "原来的文字" }
    ]
  });
  updateConversationMessage("book-a", "s-correct", 0, "修正后的显示文字");
  const message = getConversations("book-a")[0].messages[0];
  assert.equal(message.text, "修正后的显示文字");
  assert.equal(message.originalText, "原来的文字");
  assert.ok(message.editedAt);
  if (old === undefined) delete process.env.FLO_CONVERSATION_DIR;
  else process.env.FLO_CONVERSATION_DIR = old;
  delete require.cache[modulePath];
});

test("visits to the same place consolidate without merging a whole chapter", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flo-conversation-trace-"));
  const old = process.env.FLO_CONVERSATION_DIR;
  process.env.FLO_CONVERSATION_DIR = dir;
  const modulePath = require.resolve("../lib/flo-conversation-history");
  delete require.cache[modulePath];
  const { saveConversation, getConversations } = require("../lib/flo-conversation-history");
  saveConversation({ id: "first", book: "book-a", chapter: 36, anchor: { page: 2, exact: "同一处" }, createdAt: 1, messages: [{ role: "user", text: "第一段", time: 1 }] });
  const saved = saveConversation({ id: "second", book: "book-a", chapter: 36, anchor: { page: 2, exact: "同一处" }, createdAt: 2, messages: [{ role: "assistant", text: "第二段", time: 2 }] });
  assert.equal(saved.id, "first");
  assert.equal(getConversations("book-a").length, 1);
  assert.deepEqual(getConversations("book-a")[0].messages.map(message => message.text), ["第一段", "第二段"]);

  saveConversation({ id: "another-place", book: "book-a", chapter: 36, anchor: { page: 3, exact: "另一处" }, createdAt: 3, messages: [{ role: "user", text: "不会被合并" }] });
  assert.equal(getConversations("book-a").length, 2);
  if (old === undefined) delete process.env.FLO_CONVERSATION_DIR;
  else process.env.FLO_CONVERSATION_DIR = old;
  delete require.cache[modulePath];
});

test("deleting an annotation removes only its linked reading trace", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flo-conversation-annotation-link-"));
  const old = process.env.FLO_CONVERSATION_DIR;
  process.env.FLO_CONVERSATION_DIR = dir;
  const modulePath = require.resolve("../lib/flo-conversation-history");
  delete require.cache[modulePath];
  const { saveConversation, getConversations, deleteConversationsForAnnotation } = require("../lib/flo-conversation-history");
  saveConversation({
    id: "from-annotation",
    book: "book-a",
    chapter: 3,
    anchor: { page: 2, exact: "约伯", annotationId: "annotation-1" },
    messages: [{ role: "user", text: "原文：约伯" }, { role: "assistant", text: "我在。" }]
  });
  saveConversation({
    id: "free-chat",
    book: "book-a",
    chapter: 4,
    anchor: { page: 1, exact: "别处" },
    messages: [{ role: "user", text: "我想聊聊这里" }, { role: "assistant", text: "好。" }]
  });
  const result = deleteConversationsForAnnotation("book-a", "annotation-1", "约伯");
  assert.equal(result.deleted, 1);
  assert.deepEqual(getConversations("book-a").map(session => session.id), ["free-chat"]);
  if (old === undefined) delete process.env.FLO_CONVERSATION_DIR;
  else process.env.FLO_CONVERSATION_DIR = old;
  delete require.cache[modulePath];
});

test("deleted traces cannot be recreated by a late autosave", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flo-deleted-trace-"));
  const old = process.env.FLO_CONVERSATION_DIR;
  process.env.FLO_CONVERSATION_DIR = dir;
  const modulePath = require.resolve("../lib/flo-conversation-history");
  delete require.cache[modulePath];
  const { upsertConversation, deleteConversation, getConversations, deletedConversationIds } = require("../lib/flo-conversation-history");
  const session = { id: "gone", book: "book-a", chapter: 2, messages: [{ role: "user", text: "old" }] };
  upsertConversation(session);
  deleteConversation("book-a", "gone");
  assert.equal(getConversations("book-a").length, 0);
  assert.ok(deletedConversationIds("book-a").has("gone"));
  assert.throws(() => upsertConversation(session), /conversation_deleted/);
  if (old === undefined) delete process.env.FLO_CONVERSATION_DIR;
  else process.env.FLO_CONVERSATION_DIR = old;
  delete require.cache[modulePath];
});
