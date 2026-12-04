const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const Zip = require("adm-zip");

async function start(t, settings = {}, preload = []) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "rain-chamber-test-"));
  for (const entry of ["server.js", "lib", "web"]) {
    fs.cpSync(path.resolve(__dirname, "..", entry), path.join(directory, entry), { recursive:true });
  }
  fs.symlinkSync(path.resolve(__dirname, "../node_modules"), path.join(directory, "node_modules"), "junction");
  const child = spawn(process.execPath, [...preload, "server.js"], {
    cwd: directory,
    env: { READING_PORT:"0", ...settings },
    stdio:["ignore", "pipe", "pipe"]
  });
  t.after(async () => {
    if (child.exitCode === null) {
      const done = once(child, "exit");
      child.kill();
      await done;
    }
    fs.rmSync(directory, { recursive:true, force:true });
  });
  const port = await new Promise((resolve, reject) => {
    let errors = "";
    let output = "";
    const timer = setTimeout(() => reject(new Error("Server did not start: " + errors)), 5000);
    child.stderr.on("data", chunk => { errors += chunk; });
    child.stdout.on("data", chunk => {
      output += chunk;
      const match = output.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.once("exit", code => { clearTimeout(timer); reject(new Error("Server exited with " + code + ": " + errors)); });
  });
  return route => "http://127.0.0.1:" + port + route;
}

const json = value => ({
  method:"POST",
  headers:{ "Content-Type":"application/json" },
  body:JSON.stringify(value)
});

function exampleEpub() {
  const zip = new Zip();
  for (const [name, content] of Object.entries({
    "META-INF/container.xml":'<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
    "book.opf":'<package><metadata><dc:title>试读小册</dc:title></metadata><manifest><item id="one" href="one.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="one"/></spine></package>',
    "one.xhtml":"<html><body><h1>雨后</h1><p>雨停时，书页映着一盏灯。</p></body></html>"
  })) zip.addFile(name, Buffer.from(content));
  return zip.toBuffer();
}

test("a clean copy serves and stores a private library without a provider", async t => {
  const url = await start(t);
  const health = await (await fetch(url("/health"))).json();
  assert.equal(health.ok, true);
  assert.equal(health.selfCoreAuthority, false);
  assert.equal(health.pushEnabled, false);
  assert.deepEqual((await (await fetch(url("/reading/api/books"))).json()).books, []);
  assert.match(await (await fetch(url("/reading/"))).text(), /Rain Chamber/);
  assert.equal((await fetch(url("/reading/manifest.webmanifest"))).status, 200);
  assert.deepEqual(await (await fetch(url("/reading/api/ai-model"))).json(), { configured:false, source:null });
  assert.deepEqual(await (await fetch(url("/reading/api/tavily-settings"))).json(), { configured:false, source:null });
  assert.equal((await fetch(url("/data/state.json"))).status, 404);
  assert.equal((await fetch(url("/api/books"), {headers:{Origin:"https://unrelated.invalid"}})).status, 403);
  assert.equal((await fetch(url("/api/chat"), json({userMessage:"你好"}))).status, 503);
  const imported = await fetch(url("/api/import?filename=sample.epub&id=sample"), {method:"POST",body:exampleEpub()});
  assert.equal(imported.status, 200, await imported.clone().text());
  const chapter = await (await fetch(url("/api/book/sample/chapter/0"))).json();
  assert.ok(chapter.paragraphs.some(paragraph => paragraph.includes("书页映着一盏灯")));
  const mark = await fetch(url("/api/annotations"), json({
    bookId:"sample", author:"human", chapter:0, paraIdx:0, startOff:0, endOff:2, comment:"示例备注"
  }));
  assert.equal(mark.status, 200, await mark.clone().text());
  const { annotation } = await mark.json();
  const { collection } = await (await fetch(url("/api/collections"), json({name:"试读收纳袋"}))).json();
  const stored = await fetch(url(`/api/collections/${collection.id}/items`), json({
    source:{kind:"annotation",bookId:"sample",annotationId:annotation.id},
    remark:"回来看这一处"
  }));
  assert.equal(stored.status, 201, await stored.clone().text());
  const report = await fetch(url("/api/reading-report"));
  assert.equal(report.status, 200, await report.clone().text());
});

test("chat uses the configured model service without the original deployment", async t => {
  let modelRequest;
  let authorization;
  const model = http.createServer(async (req, res) => {
    if (req.url !== "/v1/chat/completions") {
      res.writeHead(404).end();
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    modelRequest = JSON.parse(Buffer.concat(chunks));
    authorization = req.headers.authorization;
    if (authorization === "Bearer invalid-key") {
      res.writeHead(401, { "Content-Type":"application/json" });
      res.end(JSON.stringify({error:{message:authorization}}));
      return;
    }
    res.writeHead(200, { "Content-Type":"application/json" });
    res.end(JSON.stringify({model:"test-model",choices:[{message:{content:"雨停之后，灯光才显出来。"}}]}));
  });
  model.listen(0, "127.0.0.1");
  await once(model, "listening");
  t.after(() => model.close());
  const url = await start(t, {
    READING_AI_API_KEY:"test-placeholder",
    READING_AI_MODEL:"test-model",
    READING_AI_BASE_URL:`http://127.0.0.1:${model.address().port}/v1`
  }, ["--require", path.join(__dirname, "fixtures", "mock-tavily.cjs")]);
  const reply = await fetch(url("/api/chat"), json({
    userMessage:"你怎么看这一页的灯光？",
    readingContext:{pageText:"雨停时，书页映着一盏灯。"}
  }));
  assert.equal(reply.status, 200, await reply.clone().text());
  assert.match((await reply.json()).text || "", /灯光/);
  assert.equal(modelRequest.model, "test-model");

  const route = url("/reading/api/ai-model");
  const origin = new URL(route).origin;
  const settings = {
    baseURL: `http://127.0.0.1:${model.address().port}/v1/`,
    model: "web-model",
    apiKey: "reader-test-key"
  };
  const webRequest = (input, method = "POST") => ({
    ...json(input), method, headers: { ...json(input).headers, Origin: origin }
  });

  const blocked = await fetch(route, { ...webRequest(settings), headers: {
    ...webRequest(settings).headers, Origin: "https://unrelated.invalid"
  } });
  assert.equal(blocked.status, 403);

  const invalid = await fetch(route + "/test", webRequest({ ...settings, apiKey: "invalid-key" }));
  assert.equal(invalid.status, 502);
  assert.doesNotMatch(await invalid.text(), /invalid-key/);
  const tested = await fetch(route + "/test", webRequest(settings));
  assert.equal(tested.status, 200, await tested.clone().text());
  assert.deepEqual(await tested.json(), { ok: true });
  assert.equal(modelRequest.model, settings.model);
  assert.equal(authorization, "Bearer reader-test-key");
  assert.deepEqual(await (await fetch(route)).json(), { configured: true, source: "environment" });

  const saved = await fetch(route, webRequest(settings));
  assert.equal(saved.status, 200, await saved.clone().text());
  const expected = { configured: true, source: "web", baseURL: settings.baseURL.slice(0, -1), model: settings.model };
  assert.deepEqual(await saved.json(), expected);
  assert.deepEqual(await (await fetch(route)).json(), expected);
  assert.equal((await fetch(url("/data/ai-model.json"))).status, 404);
  assert.equal((await fetch(url("/api/chat"), json({ userMessage: "继续读。" }))).status, 200);
  assert.equal(modelRequest.model, settings.model);
  assert.equal(authorization, "Bearer reader-test-key");

  const tavily = url("/reading/api/tavily-settings");
  const missing = await fetch(url("/api/chat"), json({ userMessage: "查这条资料", webLookup:true }));
  assert.deepEqual((await missing.json()).webResearch, {
    requested:true, available:false, reason:"not_configured", sources:[]
  });
  assert.equal((await fetch(tavily, json({ apiKey:"reader-search-fixture" }))).status, 403);
  const rejected = await fetch(tavily, webRequest({ apiKey:"rejected-search-fixture" }));
  assert.equal(rejected.status, 502);
  assert.doesNotMatch(await rejected.text(), /rejected-search-fixture/);
  const newTavily = await fetch(tavily, webRequest({ apiKey:"reader-search-fixture" }));
  assert.equal(newTavily.status, 200, await newTavily.clone().text());
  const tavilyStatus = { configured:true, source:"web" };
  assert.deepEqual(await newTavily.json(), tavilyStatus);
  assert.deepEqual(await (await fetch(tavily)).json(), tavilyStatus);
  assert.equal((await fetch(url("/data/tavily.json"))).status, 404);
  assert.equal((await (await fetch(url("/health"))).json()).webResearchConfigured, true);

  const offline = await fetch(url("/api/chat"), json({ userMessage: "继续读。" }));
  assert.equal((await offline.json()).webResearch.requested, false);
  const online = await fetch(url("/api/chat"), json({ userMessage: "查这条资料", webLookup:true }));
  assert.equal(online.status, 200, await online.clone().text());
  assert.deepEqual((await online.json()).webResearch, {
    requested:true, available:true, reason:"found",
    sources:[{ title:"查这条资料", url:"https://example.org/source" }]
  });
  const clearedTavily = await fetch(tavily, { method:"DELETE", headers:{ Origin:origin } });
  assert.deepEqual(await clearedTavily.json(), { configured:false, source:null });
  assert.deepEqual(await (await fetch(route)).json(), expected);

  const removed = await fetch(route, { method: "DELETE", headers: { Origin: origin } });
  assert.equal(removed.status, 200);
  assert.deepEqual(await removed.json(), { configured: true, source: "environment" });
});
