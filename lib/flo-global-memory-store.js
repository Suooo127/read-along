const fs = require("fs");
const path = require("path");


const DIR =
  path.join(
    __dirname,
    "../data/flo-memory"
  );


const FILE =
  path.join(
    DIR,
    "global-memory.json"
  );


function ensureDir(){

  if(!fs.existsSync(DIR)){

    fs.mkdirSync(
      DIR,
      {
        recursive: true
      }
    );

  }

}


function loadGlobalMemory(){

  ensureDir();


  if(!fs.existsSync(FILE)){

    const initial = {
      memories: []
    };


    fs.writeFileSync(
      FILE,
      JSON.stringify(
        initial,
        null,
        2
      )
    );


    return initial;

  }


  return JSON.parse(
    fs.readFileSync(
      FILE,
      "utf8"
    )
  );

}


function saveGlobalMemory(memory){

  ensureDir();


  fs.writeFileSync(
    FILE,
    JSON.stringify(
      memory,
      null,
      2
    )
  );


  return FILE;

}


function appendMemory(item){

  if(!item || !item.id){

    throw new Error(
      "Cannot append Memory without identity"
    );

  }


  const memory =
    loadGlobalMemory();


  memory.memories.push(
    item
  );


  saveGlobalMemory(
    memory
  );


  return memory;

}


module.exports = {
  loadGlobalMemory,
  saveGlobalMemory,
  appendMemory
};
