const {
  loadGlobalMemory
}=require("./flo-global-memory-store");


function shouldStoreMemory(
  candidate
){

  if(!candidate){
    return false;
  }


  if(!candidate.type){
    return false;
  }


  if(!candidate.reason){
    return false;
  }


  /*
   * 第一版只允许明确的长期阅读偏好进入 Global Memory。
   */

  if(
    candidate.type !== "reading_preference"
  ){
    return false;
  }


  const data =
    loadGlobalMemory();


  const memories =
    data?.memories || [];


  const duplicate =
    memories.some(
      memory =>
        memory.type === candidate.type &&
        memory.reason === candidate.reason
    );


  if(duplicate){
    return false;
  }


  return true;

}


module.exports = {
  shouldStoreMemory
};
