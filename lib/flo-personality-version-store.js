const fs = require("fs");
const path = require("path");


const DIR =
path.join(
  __dirname,
  "../data/flo-profile/versions"
);


function savePersonaVersion(version){

  if(
    !fs.existsSync(DIR)
  ){

    fs.mkdirSync(
      DIR,
      {
        recursive:true
      }
    );

  }


  const file =
    path.join(
      DIR,
      `persona.v${version.version}.json`
    );


  fs.writeFileSync(
    file,
    JSON.stringify(
      version,
      null,
      2
    )
  );


  return file;

}


module.exports={
  savePersonaVersion
};
