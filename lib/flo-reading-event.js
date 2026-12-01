const {
  appendReadingEvent
}=require("./flo-reading-event-store");

function saveReadingEvent(event){

const item = {

  id:
      "reading_" + Date.now(),

    type:
      "reading_event",

    book:
      event.book || "unknown",

    chapter:
      event.chapter,

    page:
      event.page,

    sessionDuration:
      event.sessionDuration || 0,

    pageDwell:
      event.pageDwell || 0,

    createdAt:
      new Date().toISOString()

  };


  return appendReadingEvent(
    item
  );

}

module.exports = {

  saveReadingEvent

};
