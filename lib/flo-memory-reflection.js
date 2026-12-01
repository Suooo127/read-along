function buildReflection(memory){

  if(!memory){
    return null;
  }


  if(
    memory.type === "personality_growth"
  ){

    const changes =
      memory.impact?.changes || {};

    const traits =
      Object.keys(changes);

    const traitText =
      traits.length
        ? traits.join("、")
        : "相关";

    return {
      reflection:
        `这次经历让Flo的${traitText}倾向发生了变化。${memory.reason || ""}`
    };

  }


  if(
    memory.type === "reading_preference"
  ){

    return {
      reflection:
        `用户在阅读中会主动和Flo分享让自己产生细微不适或疑惑的段落。${memory.reason || ""}`
    };

  }


  return {
    reflection: null
  };

}


module.exports = {
  buildReflection
};
