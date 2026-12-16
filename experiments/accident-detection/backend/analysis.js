"use strict";

const GRAVITY_MPS2 = 9.80665;
const SENSOR_SCHEMA_VERSION = 1;
const VALID_SEVERITIES = new Set(["LOW", "REVIEW", "HIGH", "CRITICAL"]);
const SEVERITY_RANK = {
  LOW: 0,
  REVIEW: 1,
  HIGH: 2,
  CRITICAL: 3,
};
const SENSOR_READING_KEYS = new Set([
  "schema_version",
  "timestamp",
  "acceleration_mps2",
  "previous_speed_kph",
  "speed_kph",
  "tilt_degrees",
  "source_id",
  "is_simulated",
]);

function validateSensorReading(reading) {
  if (!reading || typeof reading !== "object" || Array.isArray(reading)) {
    throw new TypeError("Sensor reading must be an object");
  }
  const unexpectedField = Object.keys(reading).find((key) => !SENSOR_READING_KEYS.has(key));
  if (unexpectedField) {
    throw new TypeError(`Unexpected sensor reading field: ${unexpectedField}`);
  }
  if (reading.schema_version !== SENSOR_SCHEMA_VERSION) {
    throw new TypeError(`schema_version must be ${SENSOR_SCHEMA_VERSION}`);
  }
  if (reading.is_simulated !== true) {
    throw new TypeError("Only simulated readings are accepted by this prototype");
  }
  if (
    typeof reading.timestamp !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(reading.timestamp) ||
    !Number.isFinite(Date.parse(reading.timestamp))
  ) {
    throw new TypeError("timestamp must be an ISO 8601 date-time with a timezone");
  }
  if (
    typeof reading.source_id !== "string" ||
    reading.source_id.length < 1 ||
    reading.source_id.length > 100 ||
    !/^[A-Za-z0-9._:-]+$/.test(reading.source_id)
  ) {
    throw new TypeError("source_id must be 1-100 simple identifier characters");
  }
  if (!reading.acceleration_mps2 || typeof reading.acceleration_mps2 !== "object") {
    throw new TypeError("acceleration_mps2 must contain an x, y, and z vector");
  }
  const vectorKeys = Object.keys(reading.acceleration_mps2);
  if (Array.isArray(reading.acceleration_mps2)) {
    throw new TypeError("acceleration_mps2 must contain an x, y, and z vector");
  }
  for (const axis of ["x", "y", "z"]) {
    if (!Object.hasOwn(reading.acceleration_mps2, axis)) {
      throw new TypeError(`acceleration_mps2.${axis} must be a finite value`);
    }
  }
  if (
    vectorKeys.some((key) => !["x", "y", "z"].includes(key))
  ) {
    throw new TypeError("acceleration_mps2 must contain only x, y, and z");
  }

  const { x, y, z } = reading.acceleration_mps2;
  for (const [axis, value] of Object.entries({ x, y, z })) {
    if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 500) {
      throw new RangeError(`acceleration_mps2.${axis} must be a finite value between -500 and 500`);
    }
  }

  const readings = {
    impactG: Math.hypot(x, y, z) / GRAVITY_MPS2,
    speedBeforeKph: readSpeed(reading.previous_speed_kph, "previous_speed_kph"),
    speedAfterKph: readSpeed(reading.speed_kph, "speed_kph"),
    tiltDegrees: reading.tilt_degrees,
  };
  validateDerivedReadings(readings);
  return readings;
}

function readSpeed(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 350) {
    throw new RangeError(`${name} must be between 0 and 350`);
  }
  return value;
}

function validateDerivedReadings(readings) {
  if (!Number.isFinite(readings.impactG) || readings.impactG < 0 || readings.impactG > 100) {
    throw new RangeError("acceleration magnitude must be between 0 and 100 g");
  }
  if (
    typeof readings.speedBeforeKph !== "number" ||
    !Number.isFinite(readings.speedBeforeKph) ||
    readings.speedBeforeKph < 0 ||
    readings.speedBeforeKph > 350
  ) {
    throw new RangeError("previous_speed_kph must be between 0 and 350");
  }
  if (
    typeof readings.speedAfterKph !== "number" ||
    !Number.isFinite(readings.speedAfterKph) ||
    readings.speedAfterKph < 0 ||
    readings.speedAfterKph > 350
  ) {
    throw new RangeError("speed_kph must be between 0 and 350");
  }
  if (
    typeof readings.tiltDegrees !== "number" ||
    !Number.isFinite(readings.tiltDegrees) ||
    readings.tiltDegrees < 0 ||
    readings.tiltDegrees > 180
  ) {
    throw new RangeError("tilt_degrees must be between 0 and 180");
  }
}

function analyzeWithRules(readings) {
  validateDerivedReadings(readings);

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
  const jsonText = typeof text === "string"
    ? text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : text;
  let result;
  try {
    result = JSON.parse(jsonText);
  } catch {
    throw new TypeError("Gemini response was not valid JSON");
  }

  if (
    !result ||
    typeof result !== "object" ||
    Array.isArray(result) ||
    Object.keys(result).length !== 3 ||
    Object.keys(result).some((key) => !["severity", "confidence", "reasoning"].includes(key)) ||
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
    recommendedAction: result.severity === "LOW" ? "NO_AUTOMATED_ACTION" : "MANUAL_REVIEW",
  };
}

async function analyzeWithFallback(readings, generateGeminiText) {
  const rulesAnalysis = analyzeWithRules(readings);

  if (!generateGeminiText) {
    return { analysis: rulesAnalysis, source: "rules" };
  }

  try {
    const text = await generateGeminiText(readings);
    const geminiAnalysis = parseGeminiAnalysis(text);

    const isStationaryDrop =
      readings.speedBeforeKph <= 5 &&
      readings.speedAfterKph <= 5 &&
      readings.impactG >= 8;

    if (
      isStationaryDrop &&
      SEVERITY_RANK[geminiAnalysis.severity] > SEVERITY_RANK[rulesAnalysis.severity]
    ) {
      return {
        analysis: rulesAnalysis,
        source: "rules_fallback",
        fallbackReason: `Gemini severity (${geminiAnalysis.severity}) cannot escalate a stationary drop beyond local rules (${rulesAnalysis.severity})`,
      };
    }

    if (SEVERITY_RANK[geminiAnalysis.severity] < SEVERITY_RANK[rulesAnalysis.severity]) {
      return {
        analysis: rulesAnalysis,
        source: "rules_fallback",
        fallbackReason: `Gemini severity (${geminiAnalysis.severity}) cannot downgrade local rules (${rulesAnalysis.severity})`,
      };
    }

    return { analysis: geminiAnalysis, source: "gemini" };
  } catch (error) {
    return {
      analysis: rulesAnalysis,
      source: "rules_fallback",
      fallbackReason: error instanceof Error ? error.message : "Unknown Gemini analysis failure",
    };
  }
}

module.exports = {
  analyzeWithFallback,
  analyzeWithRules,
  parseGeminiAnalysis,
  validateSensorReading,
};