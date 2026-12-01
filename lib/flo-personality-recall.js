function recallPersonalityMemory(
  selfModel
){

  const history =
    selfModel.growthHistory || [];


  if(!history.length){

    return null;

  }


  const latest =
    history[
      history.length - 1
    ];


  const changes =
    latest.changes || {};


  const traits =
    Object.keys(
      changes
    );


  if(!traits.length){

    return null;

  }


  const trait =
    traits[0];


  return {

    latestTrait:
      trait,

    change:
      changes[trait],

    reason:
      latest.reason || null,

    version:
      latest.version || null

  };

}



module.exports={
  recallPersonalityMemory
};
