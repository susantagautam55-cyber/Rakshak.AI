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

test("Gemini requests require JSON output matching the validated response fields", () => {
  const { geminiGenerationConfig } = app.locals;
  assert.equal(geminiGenerationConfig.responseMimeType, "application/json");
  assert.deepEqual(geminiGenerationConfig.responseSchema.required, [
    "severity",
    "confidence",
    "reasoning",
  ]);
  assert.deepEqual(geminiGenerationConfig.responseSchema.properties.severity.enum, [
    "LOW",
    "REVIEW",
    "HIGH",
    "CRITICAL",
  ]);
});

test("CORS allowlist can be configured from a comma-separated environment variable", () => {
  const { spawnSync } = require("node:child_process");
  const serverPath = require.resolve("../server");
  const result = spawnSync(process.execPath, [
    "-e",
    `const app = require(${JSON.stringify(serverPath)}); process.stdout.write(JSON.stringify(app.locals.corsAllowedOrigins));`,
  ], {
    encoding: "utf8",
    env: {
      ...process.env,
      CORS_ALLOWED_ORIGINS: " https://demo.example,https://admin.example, https://demo.example ",
    },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [
    "https://demo.example",
    "https://admin.example",
  ]);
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
