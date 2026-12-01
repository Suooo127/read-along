const fs = require("fs");
const path = require("path");

const DIR =
  path.join(
    __dirname,
    "../data/flo-reading"
  );

const FILE =
  path.join(
    DIR,
    "events.json"
  );


function ensureStore(){

  if(!fs.existsSync(DIR)){
    fs.mkdirSync(
      DIR,
      {
        recursive:true
      }
    );
  }


  if(!fs.existsSync(FILE)){

    fs.writeFileSync(
      FILE,
      JSON.stringify(
        {
          events:[]
        },
        null,
        2
      )
    );

  }

}


function readStore(){

  ensureStore();


  const data =
    JSON.parse(
      fs.readFileSync(
        FILE,
        "utf8"
      )
    );


  if(
    !data ||
    !Array.isArray(data.events)
  ){

    return {
      events:[]
    };

  }


  return data;

}



function appendReadingEvent(event){

  const data =
    readStore();


  data.events.push(
    event
  );


  fs.writeFileSync(
    FILE,
    JSON.stringify(
      data,
      null,
      2
    )
  );


  return event;

}



function loadReadingEvents(
  limit = 50
){

  const data =
    readStore();


  return data.events
    .slice(-limit)
    .reverse();

}



module.exports = {

  appendReadingEvent,

  loadReadingEvents

};
