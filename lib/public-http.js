const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream");

const webRoot = path.join(__dirname, "..", "web");
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8"
};
const publicFiles = new Map();

function indexFiles(directory, route = "") {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    const key = route + "/" + entry.name;
    if (entry.isDirectory()) indexFiles(filename, key);
    const type = contentTypes[path.extname(entry.name)];
    if (entry.isFile() && type) publicFiles.set(key, { filename, type });
  }
}
indexFiles(webRoot);
publicFiles.set("/", publicFiles.get("/reader.html"));

const configuredOrigins = new Set((process.env.READING_ALLOWED_ORIGINS || "")
  .split(",").filter(value => value.trim()).map(value => new URL(value.trim()).origin));
const configuredHosts = new Set([...configuredOrigins].map(origin => new URL(origin).host));
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

function allowsRequest(req, apiRequest) {
  const { host = "", origin, "sec-fetch-site": site } = req.headers;
  if (!localHost.test(host) && !configuredHosts.has(host)) return false;
  if (origin) {
    return origin === "http://" + host || origin === "https://" + host || configuredOrigins.has(origin);
  }
  return !apiRequest || site !== "cross-site";
}

function replyWithAsset(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const asset = publicFiles.get(pathname);
  if (!asset) return false;
  const info = fs.statSync(asset.filename);
  res.writeHead(200, {
    "Content-Type": asset.type,
    "Content-Length": info.size,
    "Cache-Control": "private, no-cache"
  });
  if (req.method === "HEAD") res.end();
  else pipeline(fs.createReadStream(asset.filename), res, () => {});
  return true;
}

module.exports = { allowsRequest, replyWithAsset };
