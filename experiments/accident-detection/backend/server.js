"use strict";

const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const path = require("path");
const rateLimit = require("express-rate-limit");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { analyzeWithFallback, validateSensorReading } = require("./analysis");

dotenv.config({ path: path.join(__dirname, "../../../.env") });

const app = express();
const CORS_ALLOWED_ORIGINS = [
  "http://localhost:8000",
  "http://127.0.0.1:8000",
];
app.locals.corsAllowedOrigins = CORS_ALLOWED_ORIGINS;
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && !CORS_ALLOWED_ORIGINS.includes(origin)) {
    return res.status(403).json({ error: "Origin is not allowed by the local demo API" });
  }
  next();
});
app.use(cors({ origin: CORS_ALLOWED_ORIGINS }));
app.use(express.json({ limit: "10kb" }));

app.use("/analyze", rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many requests, please try again later.",
}));

const model = process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY).getGenerativeModel({
    model: process.env.GEMINI_MODEL,
  })
  : null;

const GEMINI_PROMPT = `Analyze the following simulated vehicle sensor readings for a non-production prototype.
Return only a JSON object with exactly these fields:
{"severity":"LOW|REVIEW|HIGH|CRITICAL","confidence":0.0,"reasoning":"brief explanation"}
Confidence is an uncalibrated model estimate, not a probability.
Do not recommend contacting or dispatching emergency services.
Use REVIEW when readings are ambiguous, including isolated impacts or a stationary sensor drop.
Sensor readings:`;

app.post("/analyze", async (req, res) => {
  let analysisReadings;
  try {
    analysisReadings = validateSensorReading(req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const geminiText = model
    ? async () => {
      const result = await model.generateContent(
        `${GEMINI_PROMPT}\n${JSON.stringify(analysisReadings)}`,
      );
      return result.response.text();
    }
    : null;
  const outcome = await analyzeWithFallback(analysisReadings, geminiText);
  if (outcome.fallbackReason) {
    console.error("Gemini analysis unavailable; using local rules:", outcome.fallbackReason);
  }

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

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    analysisMode: model ? "gemini-with-rules-fallback" : "rules-only",
    automatedDispatch: false,
    uptime: process.uptime(),
  });
});

const HOST = process.env.HOST || "127.0.0.1";
const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Rakshak simulation backend listening on http://${HOST}:${PORT}`);
    console.log("Prototype mode: no emergency contacts or services are notified.");
  });
}

module.exports = app;
