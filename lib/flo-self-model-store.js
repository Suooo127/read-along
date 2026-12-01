const fs = require("fs");
const path = require("path");


const FILE =
path.join(
  __dirname,
  "../data/flo-profile/self-model.json"
);


function saveSelfModel(model){

  const data = {

    ...model,

    updatedAt:
      new Date().toISOString()

  };


console.log(
"WRITE SELF MODEL",
JSON.stringify(
data,
null,
2
)
);
  fs.writeFileSync(
    FILE,
    JSON.stringify(
      data,
      null,
      2
    )
  );


  return FILE;

}



function loadSelfModel(){

  if(
    !fs.existsSync(FILE)
  ){

    return null;

  }


  return JSON.parse(
    fs.readFileSync(
      FILE,
      "utf8"
    )
  );

}


module.exports={
  saveSelfModel,
  loadSelfModel
};
