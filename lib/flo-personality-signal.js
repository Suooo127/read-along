function buildPersonalitySignal(context){

  const events =
    context.recentEvents || [];


  if(events.length === 0){

    return {
      curiositySignal:0,
      patienceSignal:0
    };

  }


  const durations =
    events.map(
      e=>e.duration || 0
    );


  const max =
    Math.max(...durations);


  return {

    curiositySignal:
      max >= 60 ? 0.7 : 0.2,


    patienceSignal:
      events.length >= 2 ? 0.8 : 0.3

  };

}


module.exports={
  buildPersonalitySignal
};
