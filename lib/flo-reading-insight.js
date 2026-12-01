const FLO_CONFIG = require("./flo-config");


function analyzeReading(context = {}) {

  const reading =
    context.readingContext || {};

  const event =
    context.currentEvent || {};

  const recentEvents =
    reading.recentEvents || [];


  const duration =
    Number(
      event.duration ||
      reading.sessionDuration ||
      0
    );
  const unitDuration = Number(event.unitDuration || 0);


  const signals = {

    currentLongStay:
      duration >= Math.max(60, Number(context.floInterestSec) || 300),

    nearbyReadingLong:
      unitDuration >= Math.max(120, Number(context.floUnitInterestSec) || 720),

    recentEventCount:
      recentEvents.length,

    sameBook:
      event.book
        ? recentEvents.some(
            item =>
              item.book === event.book
          )
        : false,

    sameChapter:
      event.chapter != null
        ? recentEvents.some(
            item =>
              item.chapter === event.chapter
          )
        : false,

    returnedToRecentPage:
      event.page != null
        ? recentEvents.some(
            item =>
              item.page === event.page
          )
        : false

  };


  /*
   * 主要阅读模式
   *
   * 注意：
   * 这里只描述阅读行为，
   * 不推断用户的心理状态。
   */


  if (signals.currentLongStay || signals.nearbyReadingLong) {

    return {

      type: "deep_stay",

      confidence:
        FLO_CONFIG.readingInsight.deepStayConfidence,

      reason: signals.currentLongStay
        ? "long page dwell"
        : "sustained nearby reading",

      signals

    };

  }


  if (
    signals.sameBook &&
    signals.sameChapter &&
    recentEvents.length >= 3
  ) {

    return {

      type: "continuous_reading",

      confidence: 0.85,

      reason:
        "recent reading events show continuous reading",

      signals

    };

  }


  if (
    signals.returnedToRecentPage
  ) {

    return {

      type: "return_to_previous_place",

      confidence: 0.7,

      reason:
        "current page appeared in recent reading history",

      signals

    };

  }


  return {

    type: "normal",

    confidence:
      FLO_CONFIG.readingInsight.deepStayConfidence,

    reason:
      "normal reading",

    signals

  };

}


module.exports = {
  analyzeReading
};
