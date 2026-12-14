"use strict";

const VALID_SEVERITIES = new Set(["LOW", "REVIEW", "HIGH", "CRITICAL"]);

function normalizeSensorPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("Sensor payload must be an object");
  }

  const speedBeforeKph = readNumber(payload, "speedBeforeKph", "speed");
  const readings = {
    impactG: readNumber(payload, "impactG", "impact"),
    speedBeforeKph,
    speedAfterKph: readOptionalNumber(payload, "speedAfterKph", "speedAfter", speedBeforeKph),
    tiltDegrees: readNumber(payload, "tiltDegrees", "tilt"),
  };

  validateSensorReadings(readings);
  return readings;
}

function readNumber(payload, key, legacyKey) {
  const value = payload[key] ?? payload[legacyKey];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${key} must be a finite number`);
  }
  return value;
}

function readOptionalNumber(payload, key, legacyKey, fallback) {
  const value = payload[key] ?? payload[legacyKey] ?? fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${key} must be a finite number`);
  }
  return value;
}

function validateSensorReadings(readings) {
  const ranges = {
    impactG: [0, 100],
    speedBeforeKph: [0, 350],
    speedAfterKph: [0, 350],
    tiltDegrees: [0, 180],
  };

  for (const [key, [min, max]] of Object.entries(ranges)) {
    const value = readings[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
      throw new RangeError(`${key} must be between ${min} and ${max}`);
    }
  }
}

function analyzeWithRules(readings) {
  validateSensorReadings(readings);

  const { impactG, speedBeforeKph, speedAfterKph, tiltDegrees } = readings;
  const speedDropKph = Math.max(0, speedBeforeKph - speedAfterKph);

  if (speedBeforeKph <= 5 && speedAfterKph <= 5 && impactG >= 8) {
    return {
      severity: "REVIEW",
      confidence: 0.78,
      reasoning: "A large impact while nearly stationary may be a dropped or displaced sensor; verify manually.",
      recommendedAction: "MANUAL_REVIEW",
    };
  }

  if (impactG >= 12 && speedDropKph >= 25 && tiltDegrees >= 45) {
    return {
      severity: "CRITICAL",
      confidence: 0.86,
      reasoning: "The simulated readings combine a strong impact, abrupt speed loss, and high tilt.",
      recommendedAction: "MANUAL_REVIEW",
    };
  }

  if (impactG >= 10 && speedDropKph >= 20) {
    return {
      severity: "HIGH",
      confidence: 0.72,
      reasoning: "The simulated readings combine a strong impact and abrupt speed loss.",
      recommendedAction: "MANUAL_REVIEW",
    };
  }

  if (impactG >= 8 && speedDropKph >= 15) {
    return {
      severity: "HIGH",
      confidence: 0.64,
      reasoning: "The simulated readings show an impact with a notable speed loss.",
      recommendedAction: "MANUAL_REVIEW",
    };
  }

  if (impactG >= 5 || tiltDegrees >= 45) {
    return {
      severity: "REVIEW",
      confidence: 0.55,
      reasoning: "An isolated impact or tilt reading can have several causes; verify the sensor and event manually.",
      recommendedAction: "MANUAL_REVIEW",
    };
  }

  return {
    severity: "LOW",
    confidence: speedDropKph >= 25 ? 0.9 : 0.82,
    reasoning: speedDropKph >= 25
      ? "The readings show hard braking without a strong impact; this demo does not classify it as a collision."
      : "The simulated readings do not meet the demo's impact and speed-loss review thresholds.",
    recommendedAction: "NO_AUTOMATED_ACTION",
  };
}

function parseGeminiAnalysis(text) {
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new TypeError("Gemini response was not valid JSON");
  }

  if (
    !result ||
    typeof result !== "object" ||
    !VALID_SEVERITIES.has(result.severity) ||
    typeof result.confidence !== "number" ||
    !Number.isFinite(result.confidence) ||
    result.confidence < 0 ||
    result.confidence > 1 ||
    typeof result.reasoning !== "string" ||
    result.reasoning.trim().length === 0 ||
    result.reasoning.length > 500
  ) {
    throw new TypeError("Gemini response did not match the expected analysis shape");
  }

  return {
    severity: result.severity,
    confidence: result.confidence,
    reasoning: result.reasoning.trim(),
    recommendedAction: "MANUAL_REVIEW",
  };
}

module.exports = {
  analyzeWithRules,
  normalizeSensorPayload,
  parseGeminiAnalysis,
};
