function createEvolutionProposal(memory){

  const proposal = {
    changes:{},
    reason:null,
    confidence:0
  };


  if(
    memory.type === "personality_observation" &&
    memory.traits
  ){

    if(memory.traits.curious){

      proposal.changes.curiosity = 0.1;

      proposal.reason =
        "curious reading pattern";

    }


    if(memory.traits.deepReader){

      proposal.changes.patience = 0.1;

      proposal.reason =
        proposal.reason
        || "deep reading pattern";

    }


    proposal.confidence =
      memory.confidence || 0;

  }


  return proposal;

}


module.exports={
  createEvolutionProposal
};
