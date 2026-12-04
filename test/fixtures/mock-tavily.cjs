const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const https = require("node:https");
const originalRequest = https.request;

https.request = function request(options, callback) {
  if (options.hostname !== "api.tavily.com") return originalRequest.apply(this, arguments);
  assert.equal(options.path, "/search");
  assert.equal(options.method, "POST");
  const request = new EventEmitter();
  request.setTimeout = () => {};
  request.write = body => {
    const { query, search_depth: depth, api_key: embeddedKey } = JSON.parse(body);
    assert.equal(depth, "basic");
    assert.equal(embeddedKey, undefined);
    request.query = query;
  };
  request.end = () => {
    const validKey = options.headers.authorization === "Bearer reader-search-fixture";
    queueMicrotask(() => {
      const response = new EventEmitter();
      response.setEncoding = () => {};
      response.statusCode = validKey ? 200 : 401;
      callback(response);
      const results = [{ title: request.query, url: "https://example.org/source", content: "示例来源" }];
      response.emit("data", JSON.stringify(validKey ? { results } : { error: options.headers.authorization }));
      response.emit("end");
    });
  };
  return request;
};
