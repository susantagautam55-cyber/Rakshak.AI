import { createPublicContentHandlers } from "./public-content.js";
import { workspacePreview } from "../platform/workspace-preview.js";

export function createPublicRouter(pool) {
  const handlers = createPublicContentHandlers(pool);
  return async function route(method, url) {
    const parsed = new URL(url, "http://localhost");
    const previewMatch = /^\\/api\\/public\\/workspace-preview\\/([a-z_]+)\\/?$/.exec(parsed.pathname);
    if (previewMatch) {
      if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
      const workspaces = workspacePreview(previewMatch[1]);
      if (!workspaces) return { status: 404, body: { error: "PREVIEW_PROFILE_NOT_FOUND" } };
      return { status: 200, body: { workspaces } };
    }
    const match = /^\\/api\\/public\\/(news|notices)(?:\\/([^/]+))?\\/?$/.exec(parsed.pathname);
    if (!match) return { status: 404, body: { error: "NOT_FOUND" } };
    if (method !== "GET") return { status: 405, body: { error: "METHOD_NOT_ALLOWED" } };
    const kind = match[1] === "notices" ? "notice" : "news";
    if (match[2]) return handlers.detail(kind, match[2]);
    const rawLimit = parsed.searchParams.get("limit");
    if (rawLimit !== null && !/^\\d+$/.test(rawLimit)) {
      return { status: 400, body: { error: "INVALID_LIMIT" } };
    }
    return handlers.list(kind, rawLimit === null ? 20 : Number(rawLimit));
  };
}
