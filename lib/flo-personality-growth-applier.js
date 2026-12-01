const {
  createPersonaVersion
}=require("./flo-personality-version");


const {
  savePersonaVersion
}=require("./flo-personality-version-store");


const {
  refreshSelfModel
}=require("./flo-self-model-refresh");


function applyPersonalityGrowth(
  current,
  proposal,
  timeline=[],
  narrative=[]
){

  if(
    !proposal ||
    !proposal.changes ||
    Object.keys(proposal.changes).length === 0
  ){
    return null;
  }


  const latest =
    current.growthHistory?.[
      current.growthHistory.length-1
    ];


  /*
   * 如果这次 proposal 与最近一次 Growth 完全相同，
   * 不重复生成 Persona Version。
   *
   * personality_growth 属于 Self Model，
   * 不再写入 Formal Memory。
   */

  if(
    latest &&
    JSON.stringify(latest.changes)
    ===
    JSON.stringify(proposal.changes)
  ){

    return null;

  }


  const version =
    createPersonaVersion(
      current,
      proposal.changes
    );


  const file =
    savePersonaVersion(
      version
    );


  /*
    关键：

    不再使用旧 timeline
    而是把这次成长追加进去
  */

  const nextTimeline = [
    {
      version:
        version.version,

      changes:
        proposal.changes,

      reason:
        proposal.reason
    }
  ];


  const nextNarrative = [
    {
      version:
        version.version,

      narrative:
        `Flo 在版本 v${version.version} 的成长中，逐渐形成了新的行为倾向。${proposal.reason}`
    }
  ];


  const refreshed =
    refreshSelfModel(
      version.persona,
      nextTimeline,
      nextNarrative,
      version.version
    );


  return {

    version,

    file,

    selfModel:
      refreshed.model

  };

}


module.exports={
  applyPersonalityGrowth
};
