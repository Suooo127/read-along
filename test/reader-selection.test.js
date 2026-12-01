const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const test = require("node:test");

const reader = fs.readFileSync(path.join(__dirname, "../web/reader.html"), "utf8");

test("reader keeps native text selection and copy available", () => {
  assert.match(reader, /\.reader-flow, \.reader-flow \* \{[^}]*user-select:\s*text/);
  assert.match(reader, /document\.addEventListener\('selectionchange'/);
  assert.match(reader, /selection\.getRangeAt\(0\)/);
});

test("selection V2 stores a cross-paragraph range and text selectors", () => {
  assert.match(reader, /for \(let paraIdx = first\.paraIdx; paraIdx <= last\.paraIdx/);
  assert.match(reader, /segments\.push\(\{ paraIdx, startOff, endOff, quote/);
  assert.match(reader, /prefix:/);
  assert.match(reader, /suffix:/);
  assert.match(reader, /按住文字拖动，选好后点击/);
});

test("reader exposes mobile layout and no unstable page-turn animation", () => {
  const html = fs.readFileSync(path.join(__dirname, "../web/reader.html"), "utf8");
  assert.match(html, /@media \(max-width: 600px\)/);
  assert.doesNotMatch(html, /page-turning/);
  assert.doesNotMatch(html, /paperNext|paperPrev/);
});

test("reading traces provide a resume entry without changing end-session semantics", () => {
  const html = fs.readFileSync(path.join(__dirname, "../web/reader.html"), "utf8");
  assert.match(html, /flo-trace-resume/);
  assert.match(html, /function resumeFloSession/);
  assert.match(html, /flo-chat-end/);
  assert.match(html, /function endFloSession/);
});

test("bubble is draggable and search has shelf and book entry points", () => {
  const html = fs.readFileSync(path.join(__dirname, "../web/reader.html"), "utf8");
  assert.match(html, /pointerdown/);
  assert.match(html, /flo-bubble-position/);
  assert.match(html, /library-search/);
  assert.match(html, /book-search/);
  assert.doesNotMatch(html, /作者可能正在追问生命/);
});
