const fs = require("fs");
const path = require("path");

const {
  loadSelfModel,
  saveSelfModel
} = require("./flo-self-model-store");


const PROFILE =
path.join(
  __dirname,
  "../data/flo-profile/persona.json"
);


function ensureSelfModel(){

  const existing =
    loadSelfModel();


  if(existing){
    return existing;
  }


  const persona =
    JSON.parse(
      fs.readFileSync(
        PROFILE,
        "utf8"
      )
    );


  const model = {

    persona,

    growthHistory:[],

    identity:[]

  };


  saveSelfModel(model);


  return model;

}


module.exports={
  ensureSelfModel
};
