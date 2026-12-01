const {
  getRecentMemories,
  searchMemories
} = require("./flo-memory-query");


function isRelevantMemory(
  memory,
  context = {}
){

  if(!memory){
    return false;
  }


  /*
   * personality_growth
   *
   * 属于 Flo 自身成长。
   *
   * 不进入普通用户对话的 Memory Recall。
   */

  if(
    memory.type ===
    "personality_growth"
  ){

    return false;

  }


  return true;

}


function dedupeMemories(
  memories = []
){

  const seen =
    new Set();


  return memories.filter(
    memory => {

      if(
        !memory ||
        !memory.id
      ){

        return false;

      }


      if(
        seen.has(memory.id)
      ){

        return false;

      }


      seen.add(
        memory.id
      );


      return true;

    }
  );

}


function recallConversationMemory(
  context = {}
){

  /*
   * State Recall
   *
   * 回答：
   * “最近发生过什么？”
   */

  const recent =
    getRecentMemories(3)
      .filter(
        memory =>
          isRelevantMemory(
            memory,
            context
          )
      );


  /*
   * Cognitive Recall
   *
   * 回答：
   * “现在应该想起什么？”
   */

  const cognitive =
    searchMemories(
      context,
      3
    )
      .filter(
        memory =>
          isRelevantMemory(
            memory,
            context
          )
      );


  /*
   * 合并两种 Recall。
   *
   * State 与 Cognitive 允许同时存在。
   * 但同一条 Memory 只保留一次。
   */

  const recalled =
    dedupeMemories([
      ...cognitive,
      ...recent
    ]);


  return {

    recalled,

    state:
      recent,

    cognitive,

    candidates:
      getRecentMemories(5),

    count:
      recalled.length

  };

}


module.exports = {
  recallConversationMemory
};
