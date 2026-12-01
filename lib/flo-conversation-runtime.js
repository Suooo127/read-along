const {
  runConversation
} = require("./flo-chat-pipeline");

const {
  generateConversationResponse
} = require("./flo-llm-adapter");


async function runConversationRuntime(
  input = {}
){

  const pipelineResult =
    runConversation(input);


  if(
    pipelineResult.plan?.respond === false
  ){

    return {

      text: null,

      model: null,

      responded: false,

      pipeline:
        pipelineResult

    };

  }


  const conversation =
    pipelineResult.conversation;

  const response =
    await generateConversationResponse(
      conversation
    );

  // A successful HTTP response with no words looks like a silent Flo bubble.
  // Treat it as a failed turn so the reader can retry without recording an
  // empty assistant message or marking a private note as read.
  if (!String(response?.text || "").trim()) {
    throw new Error("Flo returned an empty response");
  }


  return {

    text:
      response.text,

    model:
      response.model,

    responded: true,

    pipeline:
      pipelineResult

  };

}


module.exports = {
  runConversationRuntime
};
