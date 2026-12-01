const {
  buildReflection
}=require("./flo-memory-reflection");


function processMemory(memory){

const reflection =
buildReflection(memory);


return {

...memory,

reflection:
reflection
?
reflection.reflection
:
null

};

}


module.exports={
processMemory
};
