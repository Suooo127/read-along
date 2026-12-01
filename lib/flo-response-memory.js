const fs = require("fs");
const path = require("path");


const FILE =
path.join(
  __dirname,
  "../data/flo-memory/responses.json"
);



function ensure(){

  const dir =
  path.dirname(FILE);


  if(!fs.existsSync(dir)){

    fs.mkdirSync(
      dir,
      {recursive:true}
    );

  }


  if(!fs.existsSync(FILE)){

    fs.writeFileSync(
      FILE,
      "[]"
    );

  }

}



function saveResponse(response){

  ensure();


  const list =
  JSON.parse(
    fs.readFileSync(
      FILE,
      "utf8"
    )
  );


  const item = {

    ...response,

    createdAt:
      new Date().toISOString()

  };


  list.push(item);


  fs.writeFileSync(
    FILE,
    JSON.stringify(
      list,
      null,
      2
    )
  );


  return item;

}



function getResponses(){

  ensure();


  return JSON.parse(
    fs.readFileSync(
      FILE,
      "utf8"
    )
  );

}

function findResponses(filter = {}){

  const list =
    getResponses();


  return list.filter(item => {

    return Object.keys(filter)
      .every(key =>
        item[key] === filter[key]
      );

  });

}

module.exports = {

  saveResponse,

  getResponses,

  findResponses

};
