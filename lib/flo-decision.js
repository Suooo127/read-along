function decide(
  context,
  personality = {}
) {

  const { qualifyFloInterest } = require("./flo-interest-qualification");

  const selfCore = context.selfCoreContext || {};

  let speak = false;
  let reason = "silent";

  let confidence = 0;
  let priority = "low";
  let cooldown = 0;
  let intent = "silence";
  let mode = "silent";


  const current =
    context.currentEvent || {};


  const reading =
    context.readingContext || {};


  const insight =
    context.readingInsight || {};


  /*
   * Reading Insight 是“小助手”的观察结果。
   * 它只提供当前阅读状态，
   * 不直接决定 Flo 必须说话。
   */


  if (insight.type === "deep_stay") {
    const interest = qualifyFloInterest(context.floInterestCandidate, current);
    if (interest.ok) {
      speak = true;
      reason = "qualified_reading_interest";
      confidence = interest.proof.confidence;
      priority = personality.silencePreference >= 0.8 ? "low" : "medium";
      cooldown = 300;
      intent = "companionship";
    } else {
      reason = "deep_stay_without_flo_interest";
      confidence = insight.confidence || 0.8;
    }
  }


  else if (
    insight.type === "continuous_reading"
  ) {

    /*
     * 连续阅读时默认减少打扰。
     * Flo 知道用户正在稳定阅读，
     * 所以不主动插话。
     */

    speak = false;
    reason = "continuous_reading";
    confidence =
      insight.confidence || 0.8;

    priority = "low";
    cooldown = 600;
    intent = "silence";

  }


  // Dwell alone never fabricates a Flo highlight. A trace-only action is
  // valid only when a concrete upstream candidate was supplied.
  if (
    context.floAction === "trace_only" &&
    context.floTraceCandidate &&
    typeof context.floTraceCandidate.quote === "string" &&
    context.floTraceCandidate.quote.trim()
  ) {
    mode = "trace_only";
    speak = false;
    intent = "reading_trace";
  } else if (speak) {
    mode = "invite";
  }


  const selfCoreAudit = {
    available: selfCore.available === true,
    revisionId: selfCore.available === true ? selfCore.revisionId || null : null,
    influence: "read_only_background"
  };
  if (selfCore.available === true && selfCore.reviewSnapshot) {
    selfCoreAudit.review = {
      decision: selfCore.reviewSnapshot.decision || "DEFER",
      status: selfCore.reviewSnapshot.status || "reviewed_unpromoted",
      readOnly: true
    };
  }

  return {
    speak,
    reason,
    confidence,
    priority,
    cooldown,
    intent,
    mode,
    // Self Core is visible to the decision audit as reviewed background, but
    // it never becomes a command that forces Flo to speak, trace, or invite.
    selfCore: selfCoreAudit
  };

}


module.exports = {
  decide
};
