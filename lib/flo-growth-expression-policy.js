function shouldExpressGrowth(context){


const selfContext =
context.selfContext || {};


const reflectionHint =
selfContext.reflectionHint || null;


const growthMemory =
selfContext.growthMemory || null;



if(
!reflectionHint &&
!growthMemory
){

return {

express:false,

reason:"no_growth_signal"

};

}



const duration =
context.currentEvent?.duration || 0;
console.log(
"EXPRESSION INPUT DEBUG",
JSON.stringify(
{
  reflectionHint,
  growthMemory,
  decision: context.decision,
  duration
},
null,
2
)
);


if(
reflectionHint
&&
duration >= 60
){

return {

express:true,

reason:"meaningful_reflection"

};

}



if(
growthMemory
&&
context.decision?.intent === "reflection"
){

return {

express:true,

reason:"reflection_context"

};

}



return {

express:false,

reason:"insufficient_context"

};


}



module.exports={
shouldExpressGrowth
};
