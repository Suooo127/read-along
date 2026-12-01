const {
  createSelfContext
} = require("./flo-self-model-context");

const LEGACY_PERSONALITY_ENABLED = process.env.READ_ALONG_LEGACY_PERSONALITY === "1";


function buildConversationContext({

  userMessage,

  recentMessages = [],

  readingContext = null,
  readingMemory = null,
  webResearch = null,
  selfModel = {},
  selfCoreContext = null

} = {}) {

  // Self Core is authoritative for conversation behavior. Keep the old
  // numeric persona available only for an explicit rollback/debug run.
  const selfContext = LEGACY_PERSONALITY_ENABLED
    ? createSelfContext(selfModel, { readingContext })
    : {
        floState: { personality: "neutral", persona: {} },
        growthMemory: null,
        memoryContext: {},
        reflectionHint: null,
        readingInsight: null,
        memoryHint: null
      };


  return {

    userMessage,

    recentMessages,

    readingContext,
    readingMemory,
    webResearch,
    selfContext,
    selfCoreContext

  };

}


module.exports = {

  buildConversationContext

};
