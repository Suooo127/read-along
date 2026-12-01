const {

  createMemory

}=require("./flo-memory-schema");


const {

  appendMemory,
  loadGlobalMemory,
  saveGlobalMemory

}=require("./flo-global-memory-store");


const {

  assertMemoryType,
  assertNotReadingRuntime

}=require("./flo-memory-boundary");



function recordMemory(data){

  if(!data){

    throw new Error(
      "Memory data is required"
    );

  }


  /*
   * =========================================================
   * HARD MEMORY BOUNDARY
   * =========================================================
   */

  assertMemoryType(
    data.type
  );

  assertNotReadingRuntime(
    data.type
  );


  console.log(
    "RECORD MEMORY DEBUG",
    JSON.stringify(data,null,2)
  );


  const memory =
    createMemory(data);


  appendMemory(memory);


  return memory;

}



/*
 * =========================================================
 * DELETE FORMAL MEMORY
 * =========================================================
 *
 * 只允许通过正式 Memory id 删除。
 *
 * 不负责：
 * - Reading Event
 * - Conversation History
 * - Self Model
 *
 */

function deleteMemory(id){

  if(!id){

    throw new Error(
      "Memory id is required"
    );

  }


  const data =
    loadGlobalMemory();


  if(
    !data ||
    !Array.isArray(data.memories)
  ){

    return false;

  }


  const originalLength =
    data.memories.length;


  const nextMemories =
    data.memories.filter(

      memory =>
        memory &&
        memory.id !== id

    );


  if(
    nextMemories.length ===
    originalLength
  ){

    return false;

  }


  data.memories =
    nextMemories;


  saveGlobalMemory(
    data
  );


  console.log(
    "DELETE MEMORY DEBUG",
    id
  );


  return true;

}



module.exports={

  recordMemory,

  deleteMemory

};
