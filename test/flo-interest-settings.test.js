const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const reader = fs.readFileSync(path.join(root, "web", "reader.html"), "utf8");

test("Flo interest timing is a shared server setting with bounded minutes in the reader", () => {
  assert.match(server, /FLO_INTEREST_MIN_S = 60/);
  assert.match(server, /floInterestSecOf\(state\)/);
  assert.match(server, /floInterestSec: floInterestSecOf\(state\)/);
  assert.match(reader, /共读伙伴 开始留意/);
  assert.match(reader, /flo-interest-input/);
  assert.match(reader, /apiPost\('\/settings', \{ floInterestSec: minutes \* 60 \}\)/);
  assert.match(reader, /Number\(R\.floInterestSec\) \|\| 300/);
});

test("presence menu uses distinct light icons instead of the old emoji box", () => {
  assert.match(reader, /presence-icon trace/);
  assert.match(reader, /presence-icon thought/);
  assert.match(reader, /presence-icon chat/);
  assert.doesNotMatch(reader, /🟦 看看 Flo 的标记/);
});
