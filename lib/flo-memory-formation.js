function formMemoryCandidate({
  userMessage = "",
  context = {}
} = {}) {

  const message =
    userMessage.trim();

  if (!message) {
    return null;
  }

  /*
   * 阅读器不再自动把普通对话升级为长期 Memory。
   *
   * 真正的长期记忆将由用户显式触发，
   * 后续通过独立的 Memory Tool / 开关写入。
   */

  return null;

  return {
    type: "reading_preference",

    source: "conversation",

    event: {
      book:
        context.readingContext?.currentBook || null,

      chapter:
        context.readingContext?.currentChapter ?? null,

      page:
        context.readingContext?.currentPage ?? null
    },

    reason: message,

    reflection: null
  };
}


module.exports = {
  formMemoryCandidate
};
