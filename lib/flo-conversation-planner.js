function planConversationResponse(
  context = {},
  understanding = {},
  decision = {},
  memory = {}
){

  if(!decision.respond){

    return {
      respond: false,
      style: "silent"
    };

  }


  const persona =
    context.selfContext?.floState?.persona
    || {};


  let style = "neutral";

  let askQuestion = false;
  let memoryAware = false;
let behavior = null;


if(
  memory?.recalled?.some(
    item =>
      item.type === "reading_preference"
  )
){

  memoryAware = true;

  behavior =
    "collaborative_reflection";

}

  if(
    persona.warmth >= 0.7
  ){

    style = "warm";

  }


  if(
    understanding.type === "reflection"
  ){

    style =
      style === "warm"
        ? "warm_reflection"
        : "reflection";

    askQuestion =
      persona.curiosity >= 0.7;

  }


  if(
    understanding.type === "question"
  ){

    style =
      style === "warm"
        ? "warm_answer"
        : "answer";

  }


  if(
    understanding.type === "statement"
  ){

    style =
      style === "warm"
        ? "warm_conversation"
        : "conversation";

  }


return {

  respond: true,

  style,

  askQuestion,

  memoryAware,

  behavior

};

}


module.exports = {
  planConversationResponse
};
