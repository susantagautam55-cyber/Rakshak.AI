"use strict";

const { performance } = require("node:perf_hooks");
const { analyzeSequence } = require("./sequence-features");
const { generateSequence } = require("./sequence-scenarios");

const SAMPLE_RATE_HZ = 50;
const DURATION_SECONDS = 30;
const DEFAULT_ITERATIONS = 200;
const WARMUP_ITERATIONS = 20;

function readIterations(argument) {
  if (argument === undefined) return DEFAULT_ITERATIONS;
  const iterations = Number(argument);
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 10_000) {
    throw new RangeError("iterations must be an integer from 1 to 10000");
  }
  return iterations;
}

function percentile(sortedValues, fraction) {
  return sortedValues[Math.min(
    sortedValues.length - 1,
    Math.ceil(sortedValues.length * fraction) - 1,
  )];
}

function benchmarkSequence(iterations = DEFAULT_ITERATIONS) {
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 10_000) {
    throw new RangeError("iterations must be an integer from 1 to 10000");
  }

  const sequence = generateSequence("stagedImpact", {
    sampleRateHz: SAMPLE_RATE_HZ,
    durationSeconds: DURATION_SECONDS,
    seed: 87123,
  });
  for (let index = 0; index < WARMUP_ITERATIONS; index++) {
    analyzeSequence(sequence);
  }

  if (global.gc) global.gc();
  const heapBeforeBytes = process.memoryUsage().heapUsed;
  const durationsMs = [];
  for (let index = 0; index < iterations; index++) {
    const startedAt = performance.now();
    analyzeSequence(sequence);
    durationsMs.push(performance.now() - startedAt);
  }
  const heapAfterBytes = process.memoryUsage().heapUsed;
  const sortedDurations = [...durationsMs].sort((left, right) => left - right);
  const mean = durationsMs.reduce((sum, duration) => sum + duration, 0) / iterations;

  return {
    benchmarkType: "offline synthetic sequence rule timing",
    runtime: process.version,
    sequence: {
      scenario: sequence.scenario_id,
      sampleRateHz: sequence.sample_rate_hz,
      durationSeconds: sequence.duration_seconds,
      sampleCount: sequence.samples.length,
      seed: sequence.seed,
    },
    iterations,
    warmupIterations: WARMUP_ITERATIONS,
    latencyMs: {
      min: Number(sortedDurations[0].toFixed(4)),
      median: Number(percentile(sortedDurations, 0.5).toFixed(4)),
      p95: Number(percentile(sortedDurations, 0.95).toFixed(4)),
      max: Number(sortedDurations.at(-1).toFixed(4)),
      mean: Number(mean.toFixed(4)),
    },
    heapDeltaBytes: heapAfterBytes - heapBeforeBytes,
    heapMeasurementNote: global.gc
      ? "Observed process heap delta after an explicit pre-run garbage collection; includes runtime noise and is not per-call allocation."
      : "Observed process heap delta without forced garbage collection; includes runtime noise and is not per-call allocation.",
    limitations: "Timing and heap observations are local synthetic microbenchmark results only; they are not device, production, or detector-performance evidence.",
  };
}

if (require.main === module) {
  try {
    const iterations = readIterations(process.argv[2]);
    console.log(JSON.stringify(benchmarkSequence(iterations), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { benchmarkSequence };
