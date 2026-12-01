function reflectMemory(memory){


if(!memory){
return null;
}



if(
memory.type === "personality_growth"
){


const trait =
memory.impact?.trait
||
Object.keys(
memory.impact?.changes || {}
)[0]
||
"personality";



return {


...memory,


reflection:
`这次经历让Flo的${trait}倾向发生了变化。${memory.reason}`


};


}



return memory;


}



module.exports={
reflectMemory
};
