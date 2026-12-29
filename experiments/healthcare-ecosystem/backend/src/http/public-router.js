import { createPublicContentHandlers } from "./public-content.js";

export function createPublicRouter(pool) {
  const handlers = createPublicContentHandlers(pool);
  return async function route(method, url) {
    const parsed = new URL(url, "http://localhost");
    const match = /^\/api\/public\/(news|notices)(?:\/([^/]+))?\/?$/.exec(parsed.pathname);
    if (!match) return { status: 404, body: { error: "NOT_FOUND" } };
    if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
    const kind = match[1] === "notices" ? "notice" : "news";
    if (match[2]) return handlers.detail(kind, match[2]);
    const rawLimit = parsed.searchParams.get("limit");
    if (rawLimit !== null && !/^\d+$/.test(rawLimit)) {
      return { status: 400, body: { error: "INVALID_LIMIT" } };
    }
    return handlers.list(kind, rawLimit === null ? 20 : Number(rawLimit));
  };
}
