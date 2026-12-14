"use strict";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const nativeFetch = global.fetch;

process.env.GEMINI_API_KEY = "test-only-key";
process.env.GEMINI_MODEL = "test-only-model";
global.fetch = (_url, options) => new Promise((_resolve, reject) => {
  if (!options?.signal) {
    reject(new Error("Gemini request did not include an abort signal"));
    return;
  }
  options.signal.addEventListener(
    "abort",
    () => reject(new Error("Gemini request timed out")),
    { once: true },
  );
});

const app = require("../server");
const { SCENARIOS } = require("../sensor-scenarios");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  global.fetch = nativeFetch;
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("a timed-out Gemini request aborts and returns the local-rule fallback", async () => {
  const response = await nativeFetch(`${baseUrl}/analyze`, {
    method: "POST",
    headers: {
      Origin: "http://localhost:8000",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(SCENARIOS.collision.reading),
  });

  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.analysis.source, "rules_fallback");
  assert.equal(result.analysis.severity, "CRITICAL");
  assert.equal(result.safety.automatedDispatch, false);
  assert.equal(result.safety.notificationSent, false);
});
