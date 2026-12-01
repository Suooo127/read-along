function buildConversationBehavior({
  memory = {},
  plan = {}
} = {}) {

  const cognitive =
    Array.isArray(memory.cognitive)
      ? memory.cognitive
      : [];


  /*
   * Behavior Gate
   *
   * 只有当：
   *
   * 1. 当前计划允许使用 Memory
   * 2. 当前计划存在行为定义
   *
   * 才允许 Memory 影响 Behavior。
   */

  if (
    plan.memoryAware !== true ||
    !plan.behavior
  ) {

    return {
      enabled: false,
      type: null,
      source: null,
      memoryCount: 0,
      reason: null
    };

  }


  /*
   * Cognitive Recall
   *
   * 如果存在相关长期认知，
   * Behavior 不再只是来自 plan，
   * 而是明确记录：
   *
   * “当前行为受相关用户阅读偏好影响。”
   */

  if (
    cognitive.length > 0
  ) {

    const hasReadingPreference =
      cognitive.some(
        memory =>
          memory?.type ===
          "reading_preference"
      );


    if (
      hasReadingPreference
    ) {

      return {
        enabled: true,

        type:
          plan.behavior,

        source:
          "cognitive_recall",

        memoryCount:
          cognitive.length,

        reason:
          "relevant_reading_preference"
      };

    }

  }


  /*
   * 没有可用的 Cognitive Recall。
   *
   * Behavior 仍然可以由当前 Plan 决定，
   * 但不声称它受 Memory 影响。
   */

  return {
    enabled: true,

    type:
      plan.behavior,

    source:
      "plan",

    memoryCount:
      0,

    reason:
      null
  };

}


module.exports = {
  buildConversationBehavior
};
