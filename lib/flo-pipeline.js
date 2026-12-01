const {
  decide
} = require("./flo-decision");

const {
  planMessage
} = require("./flo-message-planner");

const {
  composeMessage
} = require("./flo-message-composer");

const {
  shouldExpressGrowth
} = require("./flo-growth-expression-policy");

const {
  renderMessage
} = require("./flo-renderer");

const {
  saveResponse
} = require("./flo-response-memory");

const {
  buildReadingContext
} = require("./flo-reading-context");

const {
  analyzeReading
} = require("./flo-reading-insight");

const {
  createReadingMemoryCandidate
} = require("./flo-reading-memory-candidate");

const {
  createSelfContext
} = require("./flo-self-model-context");

const {
  applyInviteCooldown
} = require("./flo-invite-gate");

const LEGACY_PERSONALITY_ENABLED = process.env.READ_ALONG_LEGACY_PERSONALITY === "1";

function buildRuntimeSelfContext(enrichedContext, readingInsight) {
  if (LEGACY_PERSONALITY_ENABLED) {
    return createSelfContext(enrichedContext.selfModel || {}, {
      ...enrichedContext,
      readingInsight
    });
  }
  return {
    floState: { personality: "neutral", persona: {} },
    growthMemory: null,
    memoryContext: {},
    reflectionHint: null,
    readingInsight,
    memoryHint: null
  };
}


function runFlo(context) {

  /*
   * 1. Reading Context
   *
   * 统一整理 Flo 当前的阅读状态
   */
  const readingContext =
    buildReadingContext({
      book:
        context.currentEvent?.book,

      chapter:
        context.currentEvent?.chapter,

      page:
        context.currentEvent?.page,

      duration:
        context.currentEvent?.duration || 0
    });


  /*
   * 2. Enriched Context
   *
   * 把当前阅读状态放回统一 Context。
   */
  const enrichedContext = {
    ...context,
    readingContext
  };


  /*
   * 3. Reading Insight
   *
   * 先观察：
   * Flo 现在正在经历什么？
   */
  const readingInsight =
    analyzeReading(
      enrichedContext
    );

const readingMemoryCandidate =
  createReadingMemoryCandidate(
    readingInsight
  );

  console.log(
    "PIPELINE READING INSIGHT",
    readingInsight
  );


  /*
   * 4. Decision
   *
   * 再决定：
   * Flo 是否想在此刻做出回应？
   *
   * 注意：
   * Decision 现在已经能够看到 readingInsight。
   */
  const initialDecision =
    decide({
      ...enrichedContext,
      selfCoreContext: context.selfCoreContext || null,
      readingInsight
    });

  const decision = applyInviteCooldown(initialDecision, {
    lastInviteAt: context.lastInviteAt || null,
    now: context.now || Date.now()
  });


  /*
   * 5. Self Context
   *
   * 人格、自我模型、记忆等信息
   * 在这里进入表达链。
   */
  const selfContext = buildRuntimeSelfContext(enrichedContext, readingInsight);


  console.log(
    "PLANNER INPUT DEBUG",
    JSON.stringify({
      decision,
      readingContext,
      readingInsight
    }, null, 2)
  );


  /*
   * 6. Message Planning
   *
   * 根据 Decision + Flo 当前人格 + 阅读状态，
   * 决定应该以什么方式出现。
   */
  const planResult =
    planMessage(
      decision,
      selfContext.floState.persona,
      {
        readingInsight
      }
    );


  /*
   * 7. Growth Expression Policy
   */
  const growthPolicy =
    shouldExpressGrowth({
      decision,
      selfContext,
      currentEvent:
        enrichedContext.currentEvent
    });


  console.log(
    "Growth Policy DEBUG",
    JSON.stringify(
      growthPolicy,
      null,
      2
    )
  );


  /*
   * 8. Compose
   */
  const composed =
    composeMessage(
      planResult,
      {
        ...enrichedContext,

        selfContext,

        growthPolicy,

        readingInsight
      }
    );


  /*
   * 9. Render
   */
  const message =
    renderMessage(composed);


  /*
   * 10. Response Memory
   */
  if (message) {
    saveResponse(message);
  }


return {
  decision,
  selfContext,
  selfCoreContext: context.selfCoreContext?.available === true
    ? {
        available: true,
        authority: "self-core-read-only",
        revisionId: context.selfCoreContext.revisionId || null,
        profile: context.selfCoreContext.profile || "brief"
      }
    : { available: false },
  planResult,
  growthPolicy,
  composed,
  message,
  readingInsight,
  readingMemoryCandidate
};

}


module.exports = {
  runFlo
};
