"use strict";

const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const path = require("path");
const { rateLimit } = require("express-rate-limit");
const { GoogleGenerativeAI, SchemaType } = require("@google/generative-ai");
const { analyzeWithFallback, validateSensorReading } = require("./analysis");
const { createLogger } = require("./logger");
const { analyzeSequence } = require("./sequence-features");

dotenv.config({ path: path.join(__dirname, ".env") });

const GEMINI_REQUEST_TIMEOUT_MS = 15_000;
const DEFAULT_CORS_ALLOWED_ORIGINS = [
  "http://localhost:8000",
  "http://127.0.0.1:8000",
];
const GEMINI_GENERATION_CONFIG = {
  responseMimeType: "application/json",
  responseSchema: {
    type: SchemaType.OBJECT,
    properties: {
      severity: {
        type: SchemaType.STRING,
        enum: ["LOW", "REVIEW", "HIGH", "CRITICAL"],
      },
      confidence: { type: SchemaType.NUMBER },
      reasoning: { type: SchemaType.STRING },
    },
    required: ["severity", "confidence", "reasoning"],
  },
};
const app = express();

app.locals.mountSyntheticCoordinatorPreview = (pool) => {
  const { createCoordinatorPreviewRouter } = require("../../healthcare-ecosystem/coordinator-preview-router");
  const router = createCoordinatorPreviewRouter(express.Router(), pool);
  app.use("/preview/coordinator", router);
};
const logger = createLogger();
const CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS === undefined
  ? DEFAULT_CORS_ALLOWED_ORIGINS
  : [...new Set(process.env.CORS_ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean))];
app.locals.corsAllowedOrigins = CORS_ALLOWED_ORIGINS;
app.locals.geminiGenerationConfig = GEMINI_GENERATION_CONFIG;
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && !CORS_ALLOWED_ORIGINS.includes(origin)) {
    return res.status(403).json({ error: "Origin is not allowed by the local demo API" });
  }
  next();
});
app.use(cors({ origin: CORS_ALLOWED_ORIGINS }));
const analysisRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: { error: "Too many requests, please try again later." },
});
const sequenceRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: "Too many requests, please try again later." },
});

const model = process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY).getGenerativeModel({
    model: process.env.GEMINI_MODEL,
    generationConfig: GEMINI_GENERATION_CONFIG,
  }, {
    timeout: GEMINI_REQUEST_TIMEOUT_MS,
  })
  : null;

const GEMINI_PROMPT = `Analyze the following simulated vehicle sensor readings for a non-production prototype.
Return only a JSON object with exactly these fields:
{"severity":"LOW|REVIEW|HIGH|CRITICAL","confidence":0.0,"reasoning":"brief explanation"}
Confidence is an uncalibrated model estimate, not a probability.
Do not recommend contacting or dispatching emergency services.
Use REVIEW when readings are ambiguous, including isolated impacts or a stationary sensor drop.
Sensor readings:`;

app.post("/analyze", analysisRateLimit, express.json({ limit: "10kb" }), async (req, res) => {
  const analysisStartedAt = Date.now();
  let analysisReadings;
  try {
    analysisReadings = validateSensorReading(req.body);
  } catch (error) {
    logger.warn("analysis.rejected", { reasonCode: "invalid_sensor_reading" });
    return res.status(400).json({ error: error.message });
  }

  const geminiText = model
    ? async () => {
      const requestStartedAt = Date.now();
      logger.info("gemini.request.started");
      try {
        const result = await model.generateContent(
          `${GEMINI_PROMPT}\n${JSON.stringify(analysisReadings)}`,
        );
        logger.info("gemini.request.completed", {
          durationMs: Date.now() - requestStartedAt,
        });
        return result.response.text();
      } catch (error) {
        logger.warn("gemini.request.failed", {
          durationMs: Date.now() - requestStartedAt,
          errorType: error instanceof Error ? error.name : "UnknownError",
        });
        throw error;
      }
    }
    : null;
  const outcome = await analyzeWithFallback(analysisReadings, geminiText);
  if (outcome.fallbackReason) {
    logger.warn("gemini.analysis.fallback", {
      reasonCode: "invalid_or_unavailable_response",
    });
  }
  logger.info("analysis.completed", {
    durationMs: Date.now() - analysisStartedAt,
    recommendedAction: outcome.analysis.recommendedAction,
    severity: outcome.analysis.severity,
    source: outcome.source,
  });

  res.json({
    sensorSchemaVersion: 1,
    analysis: {
      ...outcome.analysis,
      source: outcome.source,
      confidenceContext: "demonstration_only",
    },
    safety: {
      automatedDispatch: false,
      notificationSent: false,
      confidenceNote: "Confidence is unvalidated and is not a probability or a medical assessment.",
    },
  });
});

app.post(
  "/analyze-sequence",
  sequenceRateLimit,
  express.json({ limit: "256kb" }),
  (req, res) => {
    const analysisStartedAt = Date.now();
    let classification;
    try {
      classification = analyzeSequence(req.body);
    } catch (error) {
      logger.warn("sequence.analysis.rejected", { reasonCode: "invalid_simulated_sequence" });
      return res.status(400).json({ error: error.message });
    }

    logger.info("sequence.analysis.completed", {
      durationMs: Date.now() - analysisStartedAt,
      pattern: classification.pattern,
      sampleCount: req.body.samples.length,
    });
    return res.json({
      sequenceFormatVersion: 1,
      analysis: {
        ...classification,
        source: "synthetic_temporal_rules",
      },
      safety: {
        automatedDispatch: false,
        notificationSent: false,
        dataPersisted: false,
        classificationContext: "synthetic_patterns_only",
      },
    });
  },
);

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    analysisMode: model ? "gemini-with-rules-fallback" : "rules-only",
    automatedDispatch: false,
    uptime: process.uptime(),
  });
});

app.use((error, _req, res, next) => {
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "JSON request exceeds the endpoint size limit" });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must be valid JSON" });
  }
  return next(error);
});

const HOST = process.env.HOST || "127.0.0.1";
const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, HOST, () => {
    logger.info("server.started", {
      host: HOST,
      port: Number(PORT),
      mode: model ? "gemini_with_rules_fallback" : "rules_only",
    });
  });
}

module.exports = app;
