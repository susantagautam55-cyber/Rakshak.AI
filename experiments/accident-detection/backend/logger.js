"use strict";

const MAX_STRING_LENGTH = 200;
const CONTROL_CHARS = /[\x00-\x1f\x7f]/g;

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

function sanitizeValue(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") {
    return value.replace(CONTROL_CHARS, "").slice(0, MAX_STRING_LENGTH);
  }
  return undefined;
}

function createLogger(write = (line) => console.log(line), now = () => new Date()) {
  function emit(level, event, details) {
    const entries = details && typeof details === "object" ? Object.entries(details) : [];
    const safeDetails = {};
    for (const [key, value] of entries) {
      if (!SAFE_FIELDS.has(key)) continue;
      const sanitized = sanitizeValue(value);
      if (sanitized !== undefined) safeDetails[key] = sanitized;
    }
    write(JSON.stringify({
      timestamp: now().toISOString(),
      level,
      event: sanitizeValue(String(event)) || "unknown",
      ...safeDetails,
    }));
  }

  return Object.freeze({
    info: (event, details = {}) => emit("info", event, details),
    warn: (event, details = {}) => emit("warn", event, details),
  });
}

module.exports = { createLogger };