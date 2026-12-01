const {
  loadGlobalMemory
}=require("./flo-global-memory-store");


const {
  isConversationRecallable
}=require("./flo-memory-boundary");

function getRecentMemories(
  limit = 5
){

  const data =
    loadGlobalMemory();


  if(
    !data ||
    !Array.isArray(data.memories)
  ){

    return [];

  }


  return data.memories
    .slice(-limit)
    .reverse();

}


/*
 * Cognitive Recall
 *
 * v0.2
 *
 * State Recall 与 Cognitive Recall 分离。
 *
 * Cognitive Recall 只寻找：
 *
 * “与当前用户认知 / 阅读表达相关的历史记忆”
 *
 * 第一版重点：
 *
 * 1. reading_preference
 *    参与用户阅读相关召回
 *
 * 2. personality_growth
 *    默认不参与普通用户阅读召回
 *
 * 3. 关键词匹配
 *    暂不使用 LLM / Embedding
 */


function searchMemories(
  context = {},
  limit = 5
){

  const data =
    loadGlobalMemory();


  if(
    !data ||
    !Array.isArray(data.memories)
  ){

    return [];

  }


  const query =
    buildSearchText(
      context
    );


  const keywords =
    extractKeywords(
      query
    );


  if(
    keywords.length === 0
  ){

    return [];

  }


const scored =
    data.memories
      .filter(
        memory =>
          isConversationRecallable(
            memory.type
          )
      )
      .map(

        memory => {

          const score =
            scoreMemory(
              memory,
              keywords,
              context
            );


          return {
            memory,
            score
          };

        }
      )
      .filter(
        item =>
          item.score > 0
      )
      .sort(
        (a, b) =>
          b.score - a.score
      );


  return scored
    .slice(0, limit)
    .map(
      item => ({
        ...item.memory,

        recallScore:
          item.score

      })
    );

}


function buildSearchText(
  context = {}
){

  const parts = [

    context.userMessage,

    context.readingContext?.currentBook

  ];


  return parts
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

}


function extractKeywords(
  text = ""
){

  const normalized =
    text
      .toLowerCase()
      .replace(
        /[，。！？、；：“”‘’（）()「」『』《》<>.,!?;:"'()[\]{}]/g,
        " "
      );


  const chineseMatches =
    normalized.match(
      /[\u4e00-\u9fff]{2,}/g
    )
    || [];


  const englishMatches =
    normalized.match(
      /[a-z0-9_]{3,}/g
    )
    || [];


  const stopWords =
    new Set([

      "这一段",
      "这一章",
      "这个",
      "那个",
      "感觉",
      "刚才",
      "现在",
      "这里",
      "有点",
      "让我",
      "可以",
      "然后",
      "用户",
      "阅读"

    ]);


  return [
    ...chineseMatches,
    ...englishMatches
  ]
    .filter(
      keyword =>
        !stopWords.has(keyword)
    )
    .filter(
      (keyword, index, array) =>
        array.indexOf(keyword) === index
    );

}


function scoreMemory(
  memory = {},
  keywords = [],
  context = {}
){

/*
 * Cognitive Recall 类型 Gate
 *
 * personality_growth
 * 属于 Flo 自身成长，不属于用户 Memory。
 *
 * Boundary filtering happens before scoring.
 *
 * Self Model types cannot reach
 * Conversation Recall.
 *
 * This guard remains as defensive protection.
 */
if(
  memory.type ===
  "personality_growth"
){

  return 0;

}

  const searchableText =
    [

      memory.reason,

      memory.reflection,

      memory.event?.reason

    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();


  let score = 0;


  for(
    const keyword of keywords
  ){

    if(
      searchableText.includes(
        keyword
      )
    ){

      /*
       * 较长关键词携带更多语义信息。
       */

      score +=
        keyword.length >= 3
          ? 2
          : 1;

    }

  }


  /*
   * reading_preference
   *
   * 这是当前 Cognitive Recall
   * 最重要的用户长期记忆类型。
   */

  if(
    memory.type ===
    "reading_preference" &&
    score > 0
  ){

    score += 2;

  }


  /*
   * 同一本书中的记忆，
   * 对当前阅读状态具有额外相关性。
   */

  const currentBook =
    context.readingContext?.currentBook;


  const memoryBook =
    memory.event?.book;


  if(
    currentBook &&
    memoryBook &&
    currentBook === memoryBook
  ){

    score += 1;

  }


  return score;

}


function getMemoryById(
  id
){

  if(!id){
    return null;
  }


  const data =
    loadGlobalMemory();


  if(
    !data ||
    !Array.isArray(data.memories)
  ){

    return null;

  }


  return (
    data.memories.find(
      memory =>
        memory.id === id
    )
    || null
  );

}


module.exports = {

  getRecentMemories,

  getMemoryById,

  searchMemories

};
