function composeConversation(context = {}) {

  const {
    userMessage = "",
    recentMessages = [],
    readingContext = {},
    readingMemory = null,
    webResearch = null,
    selfCoreContext = null,
    selfContext = {},
    memory = {},
    decision = {},
    understanding = {},
    plan = {},
    behavior = {},
    strategy = {}
  } = context;


  const normalizedReadingContext = {

    currentBook:
      readingContext.currentBook
      || null,

    currentBookTitle:
      readingContext.currentBookTitle
      || null,

    currentChapter:
      readingContext.currentChapter
      ?? null,

    currentChapterTitle:
      readingContext.currentChapterTitle
      || null,

    currentPage:
      readingContext.currentPage
      ?? null,

    pageText:
      readingContext.pageText
      || null,

    chapterText:
      readingContext.chapterText
      || null
,

    userAnnotations:
      Array.isArray(readingContext.userAnnotations)
        ? readingContext.userAnnotations.map(a => ({
            id: a.id ?? null,
            seq: a.seq ?? null,
            startOff: a.startOff ?? null,
            endOff: a.endOff ?? null,
            quote: a.excerpt || a.quote || "",
            comments:
              Array.isArray(a.comments)
                ? a.comments.map(c => ({
                    text: c.text || "",
                    createdAt: c.createdAt || null
                  }))
                : []
          }))
        : [],

    chapterAnnotations:
      Array.isArray(readingContext.chapterAnnotations)
        ? readingContext.chapterAnnotations.map(a => ({
            id: a.id ?? null,
            seq: a.seq ?? null,
            startOff: a.startOff ?? null,
            endOff: a.endOff ?? null,
            quote: a.excerpt || a.quote || "",
            comments:
              Array.isArray(a.comments)
                ? a.comments.map(c => ({
                    text: c.text || "",
                    createdAt: c.createdAt || null
                  }))
                : []
          }))
        : [],

    chapterNotes:
      Array.isArray(readingContext.chapterNotes)
        ? readingContext.chapterNotes.map(note => ({
            id:
              note.id ?? null,

            page:
              note.page ?? null,

            text:
              note.text || "",

            createdAt:
              note.createdAt || null
          }))
        : []
,

    companionProfile:
      String(readingContext.companionProfile || "").slice(0, 1800),

    companionContext:
      readingContext.companionContext && readingContext.companionContext.readOnly === true
        ? {
            intent: String(readingContext.companionContext.intent || "").slice(0, 800),
            recentEvents: Array.isArray(readingContext.companionContext.recentEvents)
              ? readingContext.companionContext.recentEvents.slice(0, 3).map(event => ({
                  type: String(event.type || "").slice(0, 80),
                  content: String(event.content || "").slice(0, 1400),
                  bookTitle: String(event.bookTitle || "").slice(0, 240),
                  chapterTitle: String(event.chapterTitle || "").slice(0, 240)
                })).filter(event => event.content)
              : []
          }
        : null

  };

  return {

    system: {

      role: "flo",

      personality:
        selfContext.floState?.personality
        || "neutral",

      persona:
        selfContext.floState?.persona
        || {},

      style:
        plan.style
        || "neutral",

      intent:
        decision.intent
        || "conversation",

      mode:
        ["silent", "trace_only", "invite"].includes(decision.mode)
          ? decision.mode
          : "silent"

    },


    conversation: {

      recentMessages,
      userMessage

    },


    messages:
      readingContext.conversation
      || [],


    readingContext:
      normalizedReadingContext,

    readingMemory:
      readingMemory && Array.isArray(readingMemory.events)
        ? {
            reason: readingMemory.reason || "none",
            events: readingMemory.events.slice(0, 3)
          }
        : { reason: "none", events: [] },

    webResearch:
      webResearch && webResearch.available === true
        ? {
            available: true,
            sources: Array.isArray(webResearch.sources)
              ? webResearch.sources.slice(0, 7).map((source) => ({
                  title: String(source.title || "").slice(0, 160),
                  url: String(source.url || "").slice(0, 900),
                  snippet: String(source.snippet || "").slice(0, 450)
                })).filter((source) => source.url)
              : []
          }
        : { available: false, sources: [] },

    selfCore:
      selfCoreContext && selfCoreContext.available === true
        ? {
            available: true,
            authority: "self-core-read-only",
            profile: selfCoreContext.profile || "brief",
            revisionId: selfCoreContext.revisionId || null,
            mayBeRevised: true,
            promptBlock: selfCoreContext.promptBlock || "",
            reviewSnapshot: selfCoreContext.reviewSnapshot && selfCoreContext.reviewSnapshot.readOnly === true
              ? {
                  decision: selfCoreContext.reviewSnapshot.decision,
                  rationale: selfCoreContext.reviewSnapshot.rationale,
                  candidateUnderstanding: selfCoreContext.reviewSnapshot.candidateUnderstanding,
                  uncertainty: selfCoreContext.reviewSnapshot.uncertainty,
                  readOnly: true,
                  isInstruction: false,
                  status: "reviewed_unpromoted"
                }
              : null
          }
        : { available: false },


    memory: {

      recalled:
        memory.recalled
        || []

    },


    understanding: {

      type:
        understanding.type
        || null,

      confidence:
        understanding.confidence
        ?? 0

    },


    plan: {

      respond:
        plan.respond !== false,

      style:
        plan.style
        || "neutral",

      askQuestion:
        plan.askQuestion === true,

      memoryAware:
        plan.memoryAware === true,

      behavior:
        plan.behavior
        || null

    },


    behavior: {

      enabled:
        behavior.enabled === true,

      type:
        behavior.type
        || null,

      source:
        behavior.source
        || null

    },


    strategy: {

      mode:
        strategy.mode
        || null,

      askQuestion:
        strategy.askQuestion === true,

      depth:
        strategy.depth
        || null,

      initiative:
        strategy.initiative
        || null,

      memoryUse:
        strategy.memoryUse
        || "implicit"

    }

  };

}


module.exports = {

  composeConversation

};
