import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const rootPrefix = root.endsWith(sep) ? root : root + sep;
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4173);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

function respond(response, status, headers, body) {
  response.writeHead(status, headers);
  response.end(body);
}

const server = createServer(async (request, response) => {
  try {
    const requestUrl = new URL(request.url || "/", "http://" + (request.headers.host || "localhost"));
    let pathname = decodeURIComponent(requestUrl.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    const filePath = resolve(join(root, "." + pathname));
    if (!filePath.startsWith(rootPrefix)) {
      respond(response, 403, { "Content-Type": "text/plain; charset=utf-8" }, "403 Forbidden");
      return;
    }
    const body = await readFile(filePath);
    const type = MIME_TYPES[extname(filePath).toLowerCase()] || "application/octet-stream";
    respond(response, 200, { "Content-Type": type, "Content-Length": body.length, "Cache-Control": "no-store" }, body);
  } catch (error) {
    const status = error && error.code === "ENOENT" ? 404 : 500;
    const message = status === 404 ? "404 Not Found" : "500 Server Error";
    respond(response, status, { "Content-Type": "text/plain; charset=utf-8" }, message);
  }
});

server.listen(port, host, () => {
  console.log("备忘录提醒已启动：http://" + host + ":" + port);
  console.log("按 Ctrl+C 停止。");
});
