import { createServer } from "node:http";
import { createPublicRouter } from "./public-router.js";

export function createPublicServer(pool) {
  const route = createPublicRouter(pool);
  return createServer(async (req, res) => {
    let result;
    try {
      result = await route(req.method, req.url);
    } catch {
      result = { status: 500, body: { error: "INTERNAL_ERROR" } };
    }
    res.writeHead(result.status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(result.body));
  });
}
