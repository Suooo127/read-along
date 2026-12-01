/*
 * FLO MEMORY BOUNDARY
 *
 * Phase 1A.1
 *
 * 本文件只定义架构边界。
 * 不负责存储、不负责召回、不负责业务逻辑。
 *
 * 核心原则：
 *
 * Reading Event   !== Memory
 * Reading State   !== Memory
 * Self Model      !== Conversation Memory
 *
 * 新功能必须遵守本 Contract。
 */


/*
 * =========================================================
 * 1. FORMAL MEMORY TYPES
 * =========================================================
 *
 * 可以进入正式 Memory Store 的类型。
 */

const MEMORY_TYPES = Object.freeze({

  CONVERSATION:
    "conversation_memory",

  READING_NOTE:
    "reading_note",

  EXTERNAL_REFERENCE:
    "external_memory_reference",

  READING_PREFERENCE:
    "reading_preference"

});


/*
 * =========================================================
 * 2. SELF MODEL TYPES
 * =========================================================
 *
 * 属于 Flo 对自身的认识。
 *
 * 它们不能进入普通 Conversation Memory Recall。
 */

const SELF_MODEL_TYPES = Object.freeze({

  PERSONALITY_GROWTH:
    "personality_growth"

});


/*
 * =========================================================
 * 3. READING / RUNTIME TYPES
 * =========================================================
 *
 * 这些东西属于阅读系统运行状态。
 *
 * 它们不是 Memory。
 */

const READING_RUNTIME_TYPES = Object.freeze({

  READING_EVENT:
    "reading_event",

  POSITION:
    "position",

  HIGHLIGHT:
    "highlight",

  ANNOTATION:
    "annotation"

});


/*
 * =========================================================
 * 4. LEGACY MEMORY FIELDS
 * =========================================================
 *
 * 旧 global.json schema。
 *
 * Phase 1A：
 * - 不删除
 * - 不迁移
 * - 不继续扩张
 *
 * 它们被冻结为 Legacy。
 */

const LEGACY_MEMORY_FIELDS = Object.freeze([

  "shortTerm",

  "longTerm",

  "topics",

  "entities"

]);


/*
 * =========================================================
 * 5. CLASSIFICATION
 * =========================================================
 */

function isMemoryType(type){

  return Object.values(MEMORY_TYPES)
    .includes(type);

}


function isSelfModelType(type){

  return Object.values(SELF_MODEL_TYPES)
    .includes(type);

}


function isReadingRuntimeType(type){

  return Object.values(READING_RUNTIME_TYPES)
    .includes(type);

}


/*
 * =========================================================
 * 6. CONVERSATION RECALL BOUNDARY
 * =========================================================
 *
 * 普通 Conversation Memory Recall
 * 只允许：
 *
 * conversation_memory
 * reading_note
 * external_memory_reference
 *
 * personality_growth 明确排除。
 * reading_event / position / highlight / annotation
 * 明确排除。
 */

const CONVERSATION_RECALL_TYPES = Object.freeze([

  MEMORY_TYPES.CONVERSATION,

  MEMORY_TYPES.READING_NOTE,

  MEMORY_TYPES.EXTERNAL_REFERENCE,

  MEMORY_TYPES.READING_PREFERENCE

]);


function isConversationRecallable(type){

  return CONVERSATION_RECALL_TYPES
    .includes(type);

}


/*
 * =========================================================
 * 7. HARD BOUNDARY HELPERS
 * =========================================================
 */

function assertMemoryType(type){

  if(!isMemoryType(type)){

    throw new Error(
      `Invalid Memory type: ${type}`
    );

  }

  return true;

}


function assertNotReadingRuntime(type){

  if(isReadingRuntimeType(type)){

    throw new Error(
      `Reading Runtime type cannot be stored as Memory: ${type}`
    );

  }

  return true;

}


/*
 * =========================================================
 * 8. EXPORT
 * =========================================================
 */

module.exports = {

  MEMORY_TYPES,

  SELF_MODEL_TYPES,

  READING_RUNTIME_TYPES,

  LEGACY_MEMORY_FIELDS,

  CONVERSATION_RECALL_TYPES,

  isMemoryType,

  isSelfModelType,

  isReadingRuntimeType,

  isConversationRecallable,

  assertMemoryType,

  assertNotReadingRuntime

};
