"use strict";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const app = require("../server");

const allowedOrigins = [
  "http://localhost:8000",
  "http://127.0.0.1:8000",
];
let server;
let baseUrl;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test("CORS allowlist contains only the documented local origins", () => {
  assert.deepEqual(app.locals.corsAllowedOrigins, allowedOrigins);
});

after(async () => {
  if (server) await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

for (const origin of allowedOrigins) {
  test(`CORS allows the documented demo origin ${origin}`, async () => {
    const response = await fetch(`${baseUrl}/health`, { headers: { Origin: origin } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
  });
}

test("CORS rejects untrusted origins, including preflight requests", async () => {
  const response = await fetch(`${baseUrl}/analyze`, {
    method: "POST",
    headers: {
      Origin: "https://untrusted.example",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    error: "Origin is not allowed by the local demo API",
  });

  const preflight = await fetch(`${baseUrl}/analyze`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://untrusted.example",
      "Access-Control-Request-Method": "POST",
    },
  });
  assert.equal(preflight.status, 403);
});
