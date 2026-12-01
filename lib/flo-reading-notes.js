const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "../data/flo-reading");
const FILE = path.join(DIR, "notes.json");

function ensureStore() {
  if (!fs.existsSync(DIR)) {
    fs.mkdirSync(DIR, { recursive: true });
  }

  if (!fs.existsSync(FILE)) {
    fs.writeFileSync(
      FILE,
      JSON.stringify({ notes: [] }, null, 2)
    );
  }
}

function readStore() {
  ensureStore();

  const data = JSON.parse(
    fs.readFileSync(FILE, "utf8")
  );

  if (!data || !Array.isArray(data.notes)) {
    return { notes: [] };
  }

  return data;
}

function writeStore(data) {
  ensureStore();

  fs.writeFileSync(
    FILE,
    JSON.stringify(data, null, 2)
  );
}

function loadNotes(bookId = null) {
  const data = readStore();

  if (!bookId) {
    return data.notes;
  }

  return data.notes.filter(
    note => note.bookId === bookId
  );
}

function appendNote(note) {
  if (!note || !note.bookId) {
    throw new Error("bookId is required");
  }

  const text = String(note.text || "").trim();

  if (!text) {
    throw new Error("text is required");
  }

  const data = readStore();

  const now = new Date().toISOString();

  const item = {
    id:
      note.id ||
      `note_${Date.now()}`,

    createdAt:
      note.createdAt ||
      now,

    updatedAt:
      note.updatedAt ||
      now,

    bookId:
      note.bookId,

    chapter:
      note.chapter ?? null,

    page:
      note.page ?? null,

    author:
      note.author || "human",

    // Ordinary notes stay private. A page whisper is an explicit invitation
    // for Flo to encounter it only when he later reaches this exact page.
    forFlo:
      note.forFlo === true,

    floReadAt:
      note.floReadAt || null,

    floOfferedAt:
      note.floOfferedAt || null,

    seqStart:
      Number.isInteger(Number(note.seqStart))
        ? Number(note.seqStart)
        : null,

    seqEnd:
      Number.isInteger(Number(note.seqEnd))
        ? Number(note.seqEnd)
        : null,

    anchorExact:
      String(note.anchorExact || "").slice(0, 1600) || null,

    text
  };

  data.notes.push(item);

  writeStore(data);

  return item;
}

function updateNote(bookId, noteId, patch) {
  const data = readStore();

  const index = data.notes.findIndex(
    note =>
      note.bookId === bookId &&
      note.id === noteId
  );

  if (index < 0) {
    return null;
  }

  const current = data.notes[index];

  const text =
    patch && patch.text !== undefined
      ? String(patch.text).trim()
      : current.text;

  if (!text) {
    throw new Error("text is required");
  }

  const updated = {
    ...current,
    text,
    forFlo:
      patch && patch.forFlo !== undefined
        ? patch.forFlo === true
        : current.forFlo === true,
    updatedAt: new Date().toISOString()
  };

  data.notes[index] = updated;

  writeStore(data);

  return updated;
}

// A whisper is marked read only after an actual reader conversation has
// completed successfully. Merely saving it, opening its page, or receiving
// a bubble must never create a false "read" signal.
function markNotesRead(bookId, noteIds) {
  const wanted = new Set(
    (Array.isArray(noteIds) ? noteIds : [])
      .map(id => String(id || ""))
      .filter(Boolean)
  );

  if (!wanted.size) return [];

  const data = readStore();
  const now = new Date().toISOString();
  const changed = [];

  data.notes = data.notes.map(note => {
    if (
      note.bookId !== bookId ||
      note.forFlo !== true ||
      note.floReadAt ||
      !wanted.has(String(note.id || ""))
    ) {
      return note;
    }

    const updated = {
      ...note,
      floReadAt: now,
      updatedAt: now
    };

    changed.push(updated);
    return updated;
  });

  if (changed.length) writeStore(data);

  return changed;
}

// "Offered" means the reader has genuinely returned to the page and the
// whisper may now be considered by Flo's interest gate. It is deliberately
// separate from "read" so a bubble or a declined conversation cannot claim
// that Flo has read the note.
function markNoteOffered(bookId, noteId) {
  const data = readStore();
  const index = data.notes.findIndex(note =>
    note.bookId === bookId &&
    note.id === noteId &&
    note.forFlo === true
  );

  if (index < 0) return null;

  const current = data.notes[index];
  if (current.floOfferedAt) return current;

  const updated = {
    ...current,
    floOfferedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  data.notes[index] = updated;
  writeStore(data);
  return updated;
}

function deleteNote(bookId, noteId) {
  const data = readStore();

  const index =
    data.notes.findIndex(
      note =>
        note.bookId === bookId &&
        note.id === noteId
    );

  if (index < 0) {
    return null;
  }

  const removed =
    data.notes.splice(index, 1)[0];

  writeStore(data);

  return removed;
}

module.exports = {
  loadNotes,
  appendNote,
  updateNote,
  markNoteOffered,
  markNotesRead,
  deleteNote
};
