function composeMessage(plan, context = {}){


if(!plan.show){

return {
type:"none",
template:null,
variables:{}
};

}



const reflectionHint =
  context.selfContext?.reflectionHint || null;

const selfCoreRevision =
  context.selfCoreContext?.available === true
    ? context.selfCoreContext.revisionId || null
    : null;



if(plan.tone === "gentle"){


if(reflectionHint){


return {


type:"reflection",

template:"memory_reflection",


variables:{
 duration:
 context.currentEvent?.duration || 0,

  selfCoreRevision,

 reflectionHint:
 context.selfContext?.reflectionHint || null,

 growthMemory:
 context.selfContext?.growthMemory || null,

 readingContext:
 context.readingContext || null,

 readingInsight:
 context.readingInsight || null
}

};


}



if(plan.style === "deep_presence"){


return {


type:"presence",

template:"deep_presence",

variables:{


 duration:
 context.currentEvent?.duration || 0,

 selfCoreRevision,


reflectionHint:null,


readingContext:
context.readingContext || null,


readingInsight:
context.readingInsight || null


}


};


}



return {


type:"presence",

template:"quiet_companion",

variables:{


 duration:
 context.currentEvent?.duration || 0,

 selfCoreRevision,


reflectionHint:null,


readingContext:
context.readingContext || null,


readingInsight:
context.readingInsight || null


}


};


}




if(plan.tone === "curious"){


return {


type:"reflection",

template:"memory_reflection",

variables:{
  duration:
  context.currentEvent?.duration || 0,

  reflectionHint,

  growthMemory:
  context.selfContext?.growthMemory || null,

  readingContext:
  context.readingContext || null,

  readingInsight:
  context.readingInsight || null
}

};


}



return {


type:"presence",

template:"neutral",

variables:{}

};


}



module.exports = {
composeMessage
};
