import { listPublicPosts, getPublicPost } from "../content/public-posts.js";

export function createPublicContentHandlers(pool) {
  return {
    async list(kind, limit = 20) {
      if (!["news", "notice"].includes(kind)) {
        return { status: 400, body: { error: "INVALID_POST_KIND" } };
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        return { status: 400, body: { error: "INVALID_LIMIT" } };
      }
      const posts = await listPublicPosts(pool, kind, limit);
      return { status: 200, body: { posts } };
    },
    async detail(kind, id) {
      if (!["news", "notice"].includes(kind)) {
        return { status: 400, body: { error: "INVALID_POST_KIND" } };
      }
      if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return { status: 400, body: { error: "INVALID_POST_ID" } };
      }
      const post = await getPublicPost(pool, kind, id);
      if (!post) return { status: 404, body: { error: "POST_NOT_FOUND" } };
      return { status: 200, body: { post } };
    }
  };
}
