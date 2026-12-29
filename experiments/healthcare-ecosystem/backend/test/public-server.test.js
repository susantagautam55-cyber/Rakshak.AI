import test from "node:test";
import assert from "node:assert/strict";
import { createPublicServer } from "../src/http/public-server.js";

test("public HTTP server returns JSON and handles query failures", async () => {
  let fail = false;
  const server = createPublicServer({ async query() {
    if (fail) throw new Error("DATABASE_FAILED");
    return { rows: [{ title: "Fictional news" }] };
  } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const response = await fetch(base + "/api/public/news");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /application\/json/);
    assert.equal((await response.json()).posts[0].title, "Fictional news");
    fail = true;
    const failed = await fetch(base + "/api/public/news");
    assert.equal(failed.status, 500);
    assert.deepEqual(await failed.json(), { error: "INTERNAL_ERROR" });
    assert.equal((await fetch(base + "/missing")).status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("local landing page and its assets are served", async () => {
  const server = createPublicServer({ async query() { return { rows: [] }; } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const page = await fetch(base + "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /News and notices/);
    for (const path of ["/app.js", "/styles.css", "/favicon.svg"]) {
      assert.equal((await fetch(base + path)).status, 200);
    }
    const news = await fetch(base + "/api/public/news");
    assert.deepEqual(await news.json(), { posts: [] });
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
