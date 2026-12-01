function createReadingMemoryCandidate(insight = {}){

  if(!insight || !insight.type){
    return null;
  }


  if(
    insight.type !== "deep_stay" &&
    insight.type !== "continuous_reading"
  ){
    return null;
  }


  return {

    type:
      "reading_preference",

    reason:

      insight.type === "deep_stay"

        ? "User often engages in long reading sessions"

        : "User shows continuous reading patterns",


    reflection:

      insight.reason || null,


    confidence:

      insight.confidence || 0.5,


    source:

      "reading_insight",


    createdAt:

      new Date().toISOString()

  };

}


module.exports = {
  createReadingMemoryCandidate
};
