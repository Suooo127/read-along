const {
  buildPersonalitySignal
}=require("./flo-personality-signal");


const {
  buildPersonalityReport
}=require("./flo-personality-report");


function updatePersonalityFromReading(events){

  const signal =
    buildPersonalitySignal({
      recentEvents: events
    });


  const report =
    buildPersonalityReport(signal);


  /*
   * Personality Observation 是一次性计算结果。
   *
   * 它用于驱动 Evolution，
   * 不属于 Formal Memory，
   * 也不再单独持久化。
   */

  const observation = {

    type:"personality_observation",

    traits:
      report.traits || {},

    confidence:
      report.confidence || 0,

    createdAt:
      new Date().toISOString()

  };


  return observation;

}


module.exports = {

  updatePersonalityFromReading

};
