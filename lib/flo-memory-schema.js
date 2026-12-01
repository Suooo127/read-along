const {
  isMemoryType,
  assertNotReadingRuntime
} = require("./flo-memory-boundary");


function createMemory({
  type,
  source,
  event,
  impact,
  reason,
  reflection
} = {}){

  if(!type){
    throw new Error(
      "Memory type is required"
    );
  }

  assertNotReadingRuntime(type);

  if(!isMemoryType(type)){
    throw new Error(
      `Invalid formal Memory type: ${type}`
    );
  }

  return {

    id:
      "mem_" + Date.now(),

    type,

    source,

    event:
      event || {},

    impact:
      impact || {},

    reason:
      reason || null,

    reflection:
      reflection || null,

    createdAt:
      new Date().toISOString()

  };

}


module.exports = {
  createMemory
};
