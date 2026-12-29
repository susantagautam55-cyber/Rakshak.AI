import test from "node:test";
import assert from "node:assert/strict";
import { createPublicRouter } from "../src/http/public-router.js";

const id = "00000000-0000-4000-8000-000000000401";

test("public routes map news and notices to their readers", async () => {
  const calls = [];
  const post = { id, kind: "news" };
  const router = createPublicRouter({ async query(sql, params) {
    calls.push(params);
    return { rows: [post] };
  } });
  assert.equal((await router("GET", "/api/public/news?limit=5")).status, 200);
  assert.deepEqual(calls[0], ["news", 5]);
  assert.equal((await router("GET", "/api/public/notices/" + id)).status, 200);
  assert.deepEqual(calls[1], ["notice", id]);
});

test("unknown routes, methods and invalid limits are rejected", async () => {
  const router = createPublicRouter({ async query() { throw new Error("UNEXPECTED_QUERY"); } });
  assert.equal((await router("GET", "/api/public/other")).status, 404);
  assert.equal((await router("POST", "/api/public/news")).status, 405);
  assert.equal((await router("GET", "/api/public/news?limit=abc")).status, 400);
  assert.equal((await router("GET", "/api/public/news?limit=0")).status, 400);
  assert.equal((await router("GET", "/api/public/news/not-an-id")).status, 400);
});

test("missing content returns not found", async () => {
  const router = createPublicRouter({ async query() { return { rows: [] }; } });
  assert.equal((await router("GET", "/api/public/news/" + id)).status, 404);
});


test("public workspace preview returns types from the backend membership model", async () => {
  const router = createPublicRouter({ async query() { throw new Error("UNEXPECTED_QUERY"); } });
  const result = await router("GET", "/api/public/workspace-preview/blood_coordination");
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {
    workspaces: [
      { type: "patient" },
      { type: "blood_coordination" }
    ]
  });
  assert.equal((await router("GET", "/api/public/workspace-preview/unknown")).status, 404);
  assert.equal((await router("POST", "/api/public/workspace-preview/doctor")).status, 405);
});
