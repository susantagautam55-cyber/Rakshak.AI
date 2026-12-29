import test from "node:test";
import assert from "node:assert/strict";
import { createPublicContentHandlers } from "../src/http/public-content.js";

const id = "00000000-0000-4000-8000-000000000401";

test("public content handlers return list and detail results", async () => {
  const post = { id, kind: "news", title: "Fictional news" };
  const pool = { async query() { return { rows: [post] }; } };
  const handlers = createPublicContentHandlers(pool);
  assert.deepEqual(await handlers.list("news"), { status: 200, body: { posts: [post] } });
  assert.deepEqual(await handlers.detail("news", id), { status: 200, body: { post } });
});

test("invalid inputs return a client error without querying", async () => {
  const pool = { async query() { throw new Error("UNEXPECTED_QUERY"); } };
  const handlers = createPublicContentHandlers(pool);
  assert.equal((await handlers.list("other")).status, 400);
  assert.equal((await handlers.list("news", 101)).status, 400);
  assert.equal((await handlers.detail("notice", "invalid")).status, 400);
});

test("missing published post returns not found", async () => {
  const handlers = createPublicContentHandlers({ async query() { return { rows: [] }; } });
  assert.deepEqual(await handlers.detail("notice", id), {
    status: 404, body: { error: "POST_NOT_FOUND" }
  });
});

test("database failures propagate to the HTTP adapter", async () => {
  const handlers = createPublicContentHandlers({ async query() { throw new Error("DATABASE_FAILED"); } });
  await assert.rejects(handlers.list("news"), /DATABASE_FAILED/);
});
