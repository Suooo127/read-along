const {
  buildConversationContext
} = require("./flo-conversation-context");

const {
  recallConversationMemory
} = require("./flo-conversation-memory-recall");

const {
  formMemoryCandidate
} = require("./flo-memory-formation");

const {
  processMemory
} = require("./flo-memory-processor");

const {
  shouldStoreMemory
} = require("./flo-memory-formation-gate");

const {
  recordMemory
} = require("./flo-memory-service");

const {
  decideConversation
} = require("./flo-conversation-decision");

const {
  understandConversation
} = require("./flo-conversation-understanding");

const {
  planConversationResponse
} = require("./flo-conversation-planner");

const {
  buildConversationBehavior
} = require("./flo-conversation-behavior");

const {
  buildConversationStrategy
} = require("./flo-conversation-strategy");

const {
  composeConversation
} = require("./flo-conversation-composer");

// The old global-memory file was a mixed store. Keep it only as an explicit
// rollback path; Reading Memory and Self Core now own their separate scopes.
const LEGACY_GLOBAL_MEMORY_ENABLED = process.env.READ_ALONG_LEGACY_GLOBAL_MEMORY === "1";


function runConversation(
  context = {}
){

    const conversationContext =
    buildConversationContext(context);


  const memory = LEGACY_GLOBAL_MEMORY_ENABLED
    ? recallConversationMemory(conversationContext)
    : { recalled: [], state: [], cognitive: [], candidates: [], count: 0, reason: "legacy_global_memory_disabled" };


  const decision =
    decideConversation(
      conversationContext
    );


  const understanding =
    understandConversation(
      conversationContext
    );


  const memoryCandidate =
    formMemoryCandidate({

      userMessage:
        conversationContext.userMessage,

      context:
        conversationContext,

      understanding

    });


  let processedMemory =
    null;

  let memoryWrite =
    null;


  if(LEGACY_GLOBAL_MEMORY_ENABLED && memoryCandidate){

    processedMemory =
      processMemory(
        memoryCandidate
      );


    if(
      shouldStoreMemory(
        processedMemory
      )
    ){

      const stored =
        recordMemory(
          processedMemory
        );


      memoryWrite = {
        stored:true,
        reason:"stored",
        memory:stored
      };

    }else{

      memoryWrite = {
        stored:false,
        reason:"gate_rejected",
        memory:null
      };

    }

  }


  const plan =
    planConversationResponse(
      conversationContext,
      understanding,
      decision,
      memory
    );


  const behavior =
    buildConversationBehavior({
      memory,
      plan
    });


  const strategy =
    buildConversationStrategy({
      behavior,
      plan
    });


  const conversation =
    composeConversation({

      ...conversationContext,

      memory,

      memoryCandidate,

      decision,

      understanding,

      plan,

      behavior,

      strategy

    });


  return {

    context:
      conversationContext,

    memory,

    memoryCandidate,

    processedMemory,

    memoryWrite,

    decision,

    understanding,

    plan,

    behavior,

    strategy,

    conversation

  };

}


module.exports = {
  runConversation
};
