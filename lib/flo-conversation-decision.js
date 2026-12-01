function decideConversation(
  context = {}
){

  const userMessage =
    context.userMessage || "";

  const selfContext =
    context.selfContext || {};

  const persona =
    selfContext.floState?.persona || {};

  const messageLength =
    userMessage.trim().length;

  let intent = "conversation";

  let tone = "neutral";

  let confidence = 0.5;


  if(
    persona.warmth >= 0.7
  ){

    tone = "warm";

  }


  if(
    persona.curiosity >= 0.7
  ){

    tone =
      tone === "warm"
        ? "warm_curious"
        : "curious";

  }


  if(
    messageLength === 0
  ){

    intent = "empty";

    confidence = 1;

  }


  return {

    respond:
      messageLength > 0,

    intent,

    tone,

    confidence

  };

}


module.exports = {
  decideConversation
};
