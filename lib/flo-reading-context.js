const fs = require("fs");
const path = require("path");

const EVENT_FILE =
  path.join(
    __dirname,
    "../data/flo-reading/events.json"
  );

function loadReadingEvents(){

  if(!fs.existsSync(EVENT_FILE)){
    return [];
  }

  const data = JSON.parse(
    fs.readFileSync(
      EVENT_FILE,
      "utf8"
    )
  );

  return Array.isArray(data.events)
    ? data.events
    : [];

}

function buildReadingContext(
  currentEvent = {},
  options = {}
) {
const allEvents =
  loadReadingEvents();

  const limit =
    options.limit || 10;

const events =
    allEvents

      .filter(
        event =>
          event.type === "reading_event"
      )
      .filter(
        event =>
          !currentEvent.book ||
          event.book === currentEvent.book
      )
      .filter(
        event =>
          currentEvent.chapter == null ||
          event.chapter === currentEvent.chapter
      )
      .slice(-limit);

  return {
    currentEvent,

    currentBook:
      currentEvent.book || null,

    currentChapter:
      currentEvent.chapter ?? null,

    currentPage:
      currentEvent.page ?? null,

    sessionDuration:
      currentEvent.duration ?? 0,

    recentEvents:
      events
  };
}

module.exports = {
  buildReadingContext
};
