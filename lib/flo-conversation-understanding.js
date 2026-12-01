function understandConversation(
  context = {}
){

  const message =
    (context.userMessage || "").trim();


  if(!message){

    return {
      type: "empty",
      confidence: 1
    };

  }


  const questionLike =
    /[?？]$/.test(message)
    ||
    /为什么|怎么|什么|是否|是不是|你觉得|怎么看/.test(message);


  if(questionLike){

    return {
      type: "question",
      confidence: 0.8
    };

  }


  const feelingLike =
    /感觉|觉得|奇怪|喜欢|讨厌|难受|开心|有趣|震撼|无聊/.test(message);


  if(feelingLike){

    return {
      type: "reflection",
      confidence: 0.75
    };

  }


  return {
    type: "statement",
    confidence: 0.6
  };

}


module.exports = {
  understandConversation
};
