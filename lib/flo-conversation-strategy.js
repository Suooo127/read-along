function buildConversationStrategy({
  behavior = {},
  plan = {}
} = {}) {

  /*
   * Behavior 未启用：
   *
   * Strategy 不主动增加任何行为。
   */
  if (
    !behavior ||
    behavior.enabled !== true
  ) {
    return {
      mode:
        null,
      askQuestion:
        plan.askQuestion === true,
      depth:
        null,
      initiative:
        null,
      memoryUse:
        "implicit"
    };
  }


  /*
   * Cognitive Recall Strategy
   *
   * Memory 可以提高 Flo 对当前对话的
   * 参与程度，但不能强制 Flo 提问。
   *
   * 是否提问仍由 Planner 决定。
   */
  if (
    behavior.source ===
    "cognitive_recall"
  ) {
    return {
      mode:
        behavior.type || null,
      askQuestion:
        plan.askQuestion === true,
      depth:
        "medium",
      initiative:
        "medium",
      memoryUse:
        "explicit_relevant"
    };
  }


  /*
   * 普通 Plan Strategy
   *
   * 没有 Cognitive Recall 时，
   * 保持原有行为。
   */
  return {
    mode:
      behavior.type || null,
    askQuestion:
      plan.askQuestion === true,
    depth:
      null,
    initiative:
      null,
    memoryUse:
      "implicit"
  };
}


module.exports = {
  buildConversationStrategy
};
