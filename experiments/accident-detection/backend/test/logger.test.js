"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createLogger } = require("../logger");

test("structured logger writes safe JSON fields and drops unapproved payload data", () => {
  const lines = [];
  const fixedTime = new Date("2026-01-01T00:00:00.000Z");
  const logger = createLogger((line) => lines.push(line), () => fixedTime);

  logger.info("analysis.completed", {
    source: "rules",
    severity: "REVIEW",
    patientName: "must not appear",
    apiKey: "must not appear",
    payload: { location: "must not appear" },
  });

  assert.deepEqual(JSON.parse(lines[0]), {
    timestamp: fixedTime.toISOString(),
    level: "info",
    event: "analysis.completed",
    source: "rules",
    severity: "REVIEW",
  });
  assert.doesNotMatch(lines[0], /must not appear|patientName|apiKey|location/);
});

test("structured logger records severity and event level", () => {
  const lines = [];
  const logger = createLogger((line) => lines.push(line));

  logger.warn("gemini.request.failed", { errorType: "Error", durationMs: 120 });

  const entry = JSON.parse(lines[0]);
  assert.equal(entry.level, "warn");
  assert.equal(entry.event, "gemini.request.failed");
  assert.equal(entry.errorType, "Error");
  assert.equal(entry.durationMs, 120);
});
