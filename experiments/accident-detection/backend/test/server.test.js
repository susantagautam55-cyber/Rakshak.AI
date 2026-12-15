"use strict";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const app = require("../server");
const { generateSequence } = require("../sequence-scenarios");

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

test("sequence endpoint returns a synthetic pattern with explicit no-dispatch safety fields", async () => {
  const sequence = generateSequence("stagedImpact");
  const response = await fetch(`${baseUrl}/analyze-sequence`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(sequence),
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.sequenceFormatVersion, 1);
  assert.equal(result.analysis.pattern, "staged_impact_like_pattern");
  assert.equal(result.analysis.source, "synthetic_temporal_rules");
  assert.equal(Object.hasOwn(result.analysis, "severity"), false);
  assert.deepEqual(result.safety, {
    automatedDispatch: false,
    notificationSent: false,
    dataPersisted: false,
    classificationContext: "synthetic_patterns_only",
  });
});

test("sequence endpoint rejects non-simulated and malformed requests with JSON 400 responses", async (t) => {
  const nonSimulated = generateSequence("normalMotion");
  nonSimulated.is_simulated = false;
  const cases = [
    ["non-simulated sequence", JSON.stringify(nonSimulated)],
    ["unknown schema", JSON.stringify({ schema_version: 1, is_simulated: true })],
    ["malformed JSON", "{\"sequence_format\":"],
  ];

  for (const [name, body] of cases) {
    await t.test(name, async () => {
      const response = await fetch(`${baseUrl}/analyze-sequence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      assert.equal(response.status, 400);
      assert.match(response.headers.get("content-type"), /application\/json/);
      assert.equal(typeof (await response.json()).error, "string");
    });
  }
});

test("sequence endpoint accepts a maximum-size trace and rejects oversized JSON", async () => {
  const maxSequence = generateSequence("pothole", {
    sampleRateHz: 50,
    durationSeconds: 30,
    seed: 87123,
  });
  const accepted = await fetch(`${baseUrl}/analyze-sequence`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(maxSequence),
  });
  assert.equal(accepted.status, 200);

  const oversized = await fetch(`${baseUrl}/analyze-sequence`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filler: "x".repeat(270_000) }),
  });
  assert.equal(oversized.status, 413);
  assert.match(oversized.headers.get("content-type"), /application\/json/);
});

test("sequence endpoint applies its request rate limit", async () => {
  const sequence = generateSequence("normalMotion", {
    sampleRateHz: 10,
    durationSeconds: 1,
  });
  let rateLimited = false;
  const originalLog = console.log;
  console.log = () => {};
  try {
    for (let requestNumber = 0; requestNumber < 40 && !rateLimited; requestNumber++) {
      const response = await fetch(`${baseUrl}/analyze-sequence`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sequence),
      });
      if (response.status === 429) rateLimited = true;
      else assert.equal(response.status, 200);
    }
  } finally {
    console.log = originalLog;
  }
  assert.equal(rateLimited, true);
});
