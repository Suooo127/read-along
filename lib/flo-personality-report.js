function buildPersonalityReport(signal){

  return {

    traits:{
      deepReader:
        signal.patienceSignal >= 0.7,

      curious:
        signal.curiositySignal >= 0.6
    },


    confidence:
      Math.max(
        signal.curiositySignal,
        signal.patienceSignal
      )

  };

}


module.exports={
  buildPersonalityReport
};
