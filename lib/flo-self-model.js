function createSelfModel(
persona,
timeline,
narrative,
version
){

console.log(
  "CREATE SELF MODEL VERSION DEBUG",
  version
);

return {

persona,

personaVersion:
  version || 1,


growthHistory:[
...timeline.map(
item=>({
version:item.version,
changes:item.changes,
reason:item.reason
})
)
],

identity:
narrative.map(
item=>item.narrative
)

};

}


module.exports={
createSelfModel
};
