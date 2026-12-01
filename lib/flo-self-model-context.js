const FLO_CONFIG = require("./flo-config");

const {
recallPersonalityMemory
}=require("./flo-personality-recall");


const {
buildMemoryContext
}=require("./flo-memory-context");



function createSelfContext(
selfModelState,
runtimeContext={}
){


const persona =
selfModelState.currentPersona
||
selfModelState.persona
||
{};



let personality =
"neutral";



if(
persona.curiosity >= FLO_CONFIG.personality.curiosityThreshold
){

personality =
"curious";

}



if(
persona.warmth >= FLO_CONFIG.personality.warmthThreshold
){

personality =
personality === "curious"
? "warm_curious"
: "warm";

}



const growthMemory =
recallPersonalityMemory(
selfModelState
);



const memoryContext =
buildMemoryContext();



const latestMemory =
memoryContext.latestMemory || null;



const reflectionHint =
latestMemory?.reflection || null;



const readingInsight =
runtimeContext.readingInsight
||
selfModelState.readingInsight
||
null;



return {


floState:{
personality,
persona
},


growthMemory,


memoryContext,


reflectionHint,


readingInsight,



memoryHint:
growthMemory
? `Flo recently changed ${growthMemory.latestTrait} by ${growthMemory.change}.`
: null


};


}



module.exports={
createSelfContext
};
