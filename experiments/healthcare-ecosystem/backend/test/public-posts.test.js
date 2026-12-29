import test from "node:test";
import assert from "node:assert/strict";
import { listPublicPosts } from "../src/content/public-posts.js";

test("public posts use the requested category and publication window", async () => {
  const rows = [{ id: "post", kind: "notice", title: "Fictional notice" }];
  const pool = { async query(sql, params) {
    assert.match(sql, /state = 'published'/);
    assert.match(sql, /published_at <= now\(\)/);
    assert.match(sql, /ends_at > now\(\)/);
    assert.deepEqual(params, ["notice", 20]);
    return { rows };
  } };
  assert.deepEqual(await listPublicPosts(pool, "notice"), rows);
});

test("unknown categories and invalid limits are rejected", async () => {
  const pool = { async query() { throw new Error("UNEXPECTED_QUERY"); } };
  await assert.rejects(listPublicPosts(pool, "private"), /INVALID_POST_KIND/);
  await assert.rejects(listPublicPosts(pool, "news", 0), /INVALID_LIMIT/);
});

test("public post detail uses the publication window and requested kind", async () => {
  const { getPublicPost } = await import("../src/content/public-posts.js");
  const post = { id: "post", kind: "news", title: "Fictional news" };
  const pool = { async query(sql, params) {
    assert.match(sql, /state = 'published'/);
    assert.match(sql, /published_at <= now\(\)/);
    assert.match(sql, /ends_at > now\(\)/);
    assert.deepEqual(params, ["news", "post"]);
    return { rows: [post] };
  } };
  assert.deepEqual(await getPublicPost(pool, "news", "post"), post);
});

test("missing public post returns null and invalid inputs are rejected", async () => {
  const { getPublicPost } = await import("../src/content/public-posts.js");
  const pool = { async query() { return { rows: [] }; } };
  assert.equal(await getPublicPost(pool, "notice", "missing"), null);
  await assert.rejects(getPublicPost(pool, "other", "post"), /INVALID_POST_KIND/);
  await assert.rejects(getPublicPost(pool, "news", ""), /INVALID_POST_ID/);
});
