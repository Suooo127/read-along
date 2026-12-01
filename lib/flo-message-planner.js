function planMessage(
decision,
personality={},
context={}
){

  if(!decision.speak){

    return {
      show:false,
      tone:"silent",
      length:"none",
      askQuestion:false
    };

  }

if(decision.intent === "companionship"){

if(
context.readingInsight?.type === "deep_stay"
){

return {
  show:true,
  tone:"gentle",
  style:"deep_presence",
  length:"short",
  askQuestion:false
};

}

return {
  show:true,
  tone:"gentle",
  style:"normal_presence",
  length:"short",
  askQuestion:false
};

}

if(decision.intent === "reflection"){

  return {
    show:true,
    tone:"curious",
    length:"medium",
    askQuestion:
      personality.curiosity >= 0.7
  };

}

  return {
    show:true,
    tone:"neutral",
    length:"short",
    askQuestion:false
  };

}


module.exports = {
  planMessage
};
