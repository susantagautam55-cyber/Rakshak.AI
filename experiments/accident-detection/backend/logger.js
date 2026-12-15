"use strict";

const SAFE_FIELDS = new Set([
  "durationMs",
  "errorType",
  "host",
  "mode",
  "pattern",
  "port",
  "reasonCode",
  "recommendedAction",
  "sampleCount",
  "severity",
  "source",
]);

function createLogger(write = (line) => console.log(line), now = () => new Date()) {
  function emit(level, event, details) {
    const safeDetails = Object.fromEntries(
      Object.entries(details).filter(([key, value]) =>
        SAFE_FIELDS.has(key) &&
        (typeof value === "string" || typeof value === "number" || typeof value === "boolean"),
      ),
    );
    write(JSON.stringify({
      timestamp: now().toISOString(),
      level,
      event,
      ...safeDetails,
    }));
  }

  return Object.freeze({
    info: (event, details = {}) => emit("info", event, details),
    warn: (event, details = {}) => emit("warn", event, details),
  });
}

module.exports = { createLogger };
