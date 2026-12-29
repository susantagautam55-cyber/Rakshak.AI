import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createPublicRouter } from "./public-router.js";

const landingFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]]
]);

export function createPublicServer(pool) {
  const route = createPublicRouter(pool);
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname;
      const asset = landingFiles.get(path);
      if (req.method === "GET" && asset) {
        const content = await readFile(new URL("../../../../../" + asset[0], import.meta.url));
        res.writeHead(200, { "Content-Type": asset[1] });
        res.end(content);
        return;
      }
      const result = await route(req.method, req.url);
      res.writeHead(result.status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(result.body));
    } catch {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "INTERNAL_ERROR" }));
    }
  });
}
