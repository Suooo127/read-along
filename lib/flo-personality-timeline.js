const fs = require("fs");
const path = require("path");


const DIR =
path.join(
  __dirname,
  "../data/flo-memory/personality-audit"
);


function loadTimeline(){

  if(
    !fs.existsSync(DIR)
  ){

    return [];

  }


  const files =
    fs.readdirSync(DIR)
      .filter(
        file =>
          file.endsWith(".json")
      );


  return files
    .map(
      file =>
        JSON.parse(
          fs.readFileSync(
            path.join(
              DIR,
              file
            ),
            "utf8"
          )
        )
    )
    .sort(
      (a,b)=>
        a.version-b.version
    );

}


module.exports={
  loadTimeline
};
