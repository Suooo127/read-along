const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const reader = fs.readFileSync(path.join(__dirname, "..", "web", "reader.html"), "utf8");

test("reader offers an active question path that preserves the human annotation", () => {
  assert.match(reader, /sheet-ask-flo/);
  assert.match(reader, /if \(R\.sheetMode === 'create'\)/);
  assert.match(reader, /else if \(R\.detailAnno\)/);
  assert.match(reader, /let note =/);
  assert.match(reader, /await apiPost\('\/annotations'/);
  assert.match(reader, /await openFloChat\(\)/);
  assert.match(reader, /input\.value = `原文：\$\{quote\}/);
  assert.match(reader, /await sendFloMessage\(\)/);
});
