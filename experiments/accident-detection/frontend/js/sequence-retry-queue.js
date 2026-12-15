"use strict";

(function exposeSequenceRetryQueue(root, factory) {
  const queueModule = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = queueModule;
  } else {
    root.RakshakSequenceRetryQueue = queueModule;
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
  const SEQUENCE_FORMAT = "rakshak.synthetic-sensor-sequence";
  const TOP_LEVEL_KEYS = new Set([
    "sequence_format",
    "format_version",
    "is_simulated",
    "scenario_id",
    "scenario_label",
    "category",
    "description",
    "seed",
    "sample_rate_hz",
    "duration_seconds",
    "samples",
    "limitations",
  ]);
  const SAMPLE_KEYS = new Set([
    "time_ms",
    "acceleration_mps2",
    "speed_kph",
    "orientation_degrees",
  ]);

  function isValidSimulatedSequence(sequence, sequenceModule) {
    const scenario = sequenceModule?.SEQUENCE_SCENARIOS?.[sequence?.scenario_id];
    return Boolean(
      sequence &&
      typeof sequence === "object" &&
      !Array.isArray(sequence) &&
      scenario &&
      sequence.sequence_format === SEQUENCE_FORMAT &&
      sequence.format_version === 1 &&
      sequence.is_simulated === true &&
      sequence.scenario_label === scenario.label &&
      sequence.category === scenario.category &&
      sequence.description === scenario.description &&
      sequence.limitations === sequenceModule.SEQUENCE_LIMITATIONS &&
      Number.isSafeInteger(sequence.seed) &&
      sequence.seed >= 0 &&
      sequence.seed <= 0xFFFFFFFF &&
      Object.keys(sequence).every((key) => TOP_LEVEL_KEYS.has(key)) &&
      Number.isSafeInteger(sequence.sample_rate_hz) &&
      sequence.sample_rate_hz >= 10 &&
      sequence.sample_rate_hz <= 50 &&
      Number.isSafeInteger(sequence.duration_seconds) &&
      sequence.duration_seconds >= 1 &&
      sequence.duration_seconds <= 30 &&
      Array.isArray(sequence.samples) &&
      sequence.samples.length === sequence.sample_rate_hz * sequence.duration_seconds &&
      sequence.samples.every((sample, index) =>
        sample &&
        typeof sample === "object" &&
        !Array.isArray(sample) &&
        Object.keys(sample).every((key) => SAMPLE_KEYS.has(key)) &&
        sample.time_ms === Math.round(index * 1000 / sequence.sample_rate_hz) &&
        sample.acceleration_mps2 &&
        typeof sample.acceleration_mps2 === "object" &&
        !Array.isArray(sample.acceleration_mps2) &&
        Object.keys(sample.acceleration_mps2).every((axis) => ["x", "y", "z"].includes(axis)) &&
        ["x", "y", "z"].every((axis) =>
          Number.isFinite(sample.acceleration_mps2[axis]),
        ) &&
        Object.values(sample.acceleration_mps2).every((value) => Math.abs(value) <= 500) &&
        Number.isFinite(sample.speed_kph) &&
        sample.speed_kph >= 0 &&
        sample.speed_kph <= 350 &&
        sample.orientation_degrees &&
        typeof sample.orientation_degrees === "object" &&
        !Array.isArray(sample.orientation_degrees) &&
        Object.keys(sample.orientation_degrees).every((axis) =>
          ["roll", "pitch", "yaw"].includes(axis),
        ) &&
        ["roll", "pitch", "yaw"].every((axis) =>
          Number.isFinite(sample.orientation_degrees[axis]) &&
          Math.abs(sample.orientation_degrees[axis]) <= 360,
        ),
      ),
    );
  }

  function createSequenceRetryQueue(options = {}) {
    const fetchImpl = options.fetchImpl;
    const endpoint = options.endpoint ?? "http://localhost:3000/analyze-sequence";
    const onState = options.onState ?? (() => {});
    const maxEntries = options.maxEntries ?? 8;
    const browser = options.browser;
    const sequenceModule = options.sequenceModule;
    if (typeof fetchImpl !== "function") {
      throw new TypeError("fetchImpl must be a function");
    }
    if (!sequenceModule?.SEQUENCE_SCENARIOS || !sequenceModule?.SEQUENCE_LIMITATIONS) {
      throw new TypeError("sequenceModule must provide the generated synthetic profiles");
    }
    if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 32) {
      throw new RangeError("maxEntries must be an integer from 1 to 32");
    }

    const entries = [];
    let nextId = 0;
    let flushing = false;

    function emit(type, entry, result) {
      onState({
        type,
        scenarioId: entry.sequence.scenario_id,
        result,
        pendingCount: entries.length,
      });
    }

    async function send(entry) {
      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry.sequence),
        });
      } catch {
        return { type: "queued" };
      }

      if (!response.ok) {
        return response.status === 429 || response.status >= 500
          ? { type: "queued" }
          : { type: "failed" };
      }

      try {
        const result = await response.json();
        if (
          !result?.analysis ||
          typeof result.analysis.pattern !== "string" ||
          !Object.hasOwn(result.analysis, "features") ||
          result.safety?.automatedDispatch !== false ||
          result.safety?.notificationSent !== false ||
          result.safety?.dataPersisted !== false
        ) {
          return { type: "failed" };
        }
        return { type: "sent", result };
      } catch {
        return { type: "failed" };
      }
    }

    async function flush() {
      if (flushing) return;
      flushing = true;
      try {
        while (entries.length > 0) {
          const entry = entries[0];
          const outcome = await send(entry);
          if (outcome.type === "queued") {
            emit("queued", entry);
            return;
          }
          entries.shift();
          emit(outcome.type, entry, outcome.result);
        }
      } finally {
        flushing = false;
      }
    }

    async function submit(sequence) {
      if (!isValidSimulatedSequence(sequence, sequenceModule)) {
        throw new TypeError("Only valid explicitly simulated sequences may be queued");
      }
      if (entries.length >= maxEntries) {
        return { status: "full", pendingCount: entries.length };
      }

      const entry = {
        id: ++nextId,
        sequence: JSON.parse(JSON.stringify(sequence)),
      };
      entries.push(entry);
      if (browser?.navigator?.onLine === false) {
        emit("queued", entry);
        return { status: "queued", pendingCount: entries.length };
      }

      await flush();
      const pending = entries.some(({ id }) => id === entry.id);
      return {
        status: pending ? "queued" : "processed",
        pendingCount: entries.length,
      };
    }

    function attach(target = browser) {
      if (!target?.addEventListener) return () => {};
      const replay = () => flush();
      target.addEventListener("online", replay);
      return () => target.removeEventListener?.("online", replay);
    }

    return Object.freeze({
      attach,
      flush,
      get pendingCount() {
        return entries.length;
      },
      submit,
    });
  }

  return Object.freeze({ createSequenceRetryQueue, isValidSimulatedSequence });
}));
