const {
getRecentMemories
}=require("./flo-memory-query");


const {
reflectMemory
}=require("./flo-memory-reflector");



function buildMemoryContext(){


const memories =
getRecentMemories(5)
.map(
memory =>
reflectMemory(memory)
);



return {


recentMemories:
memories,


latestMemory:
memories[0] || null


};


}




module.exports={
buildMemoryContext
};
