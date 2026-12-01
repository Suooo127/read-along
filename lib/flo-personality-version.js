function createPersonaVersion(
current,
changes
){

const persona = {
  ...current.persona
};


Object.keys(changes)
.forEach(
key=>{

persona[key] =
(persona[key] || 0)
+
changes[key];

}
);


return {

version:
(current.personaVersion || current.version || 1)+1,

persona,

createdAt:
new Date().toISOString()

};

}


module.exports={
createPersonaVersion
};
