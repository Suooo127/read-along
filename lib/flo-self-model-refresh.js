const {
  createSelfModel
}=require("./flo-self-model");


const {
  saveSelfModel
}=require("./flo-self-model-store");



function refreshSelfModel(
persona,
timeline,
narrative,
version
){

const model =
createSelfModel(
persona,
timeline,
narrative,
version
);
  const file =
    saveSelfModel(
      model
    );


  return {

    model,

    file

  };

}



module.exports={
  refreshSelfModel
};
