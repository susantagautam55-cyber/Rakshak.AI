"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {
  SEQUENCE_LIMITATIONS,
  SEQUENCE_SCENARIOS,
  generateSequence,
} = require("../../backend/sequence-scenarios");
const retryQueueModule = require("./sequence-retry-queue");
const { initialize } = require("./trace-replay");

const pagePath = path.join(__dirname, "../trace-replay.html");
const pageMarkup = readFileSync(pagePath, "utf8");

function createElement() {
  return {
    children: [],
    dataset: {},
    disabled: false,
    textContent: "",
    value: "",
    attributes: {},
    append(child) {
      this.children.push(child);
    },
    replaceChildren(...children) {
      this.children = children;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    click() {},
  };
}

function createReplay(fetchImpl = async () => ({
  ok: true,
  json: async () => ({
    analysis: {
      pattern: "low_motion_pattern",
      features: { peakAccelerationMps2: 0.4 },
    },
    safety: {
      automatedDispatch: false,
      notificationSent: false,
      dataPersisted: false,
    },
  }),
})) {
  const ids = [
    "traceScenario",
    "traceDescription",
    "traceLabel",
    "traceEventMarkers",
    "playTraceBtn",
    "pauseTraceBtn",
    "downloadTraceBtn",
    "analyzeTraceBtn",
    "tracePosition",
    "traceStatus",
    "sequenceAnalysisStatus",
    "sequenceAnalysisFeatures",
    "accelerationChart",
    "speedChart",
    "orientationChart",
    "sampleTime",
    "sampleAcceleration",
    "sampleSpeed",
    "sampleOrientation",
  ];
  const elements = Object.fromEntries(ids.map((id) => [id, createElement()]));
  const pendingFrames = new Map();
  let nextFrameId = 0;
  const document = {
    getElementById: (id) => elements[id],
    createElement,
    createElementNS: () => createElement(),
  };
  const browser = {
    cancelAnimationFrame: (id) => pendingFrames.delete(id),
    performance: { now: () => 0 },
    fetch: fetchImpl,
    requestAnimationFrame(callback) {
      const id = ++nextFrameId;
      pendingFrames.set(id, callback);
      return id;
    },
  };
  initialize(document, {
    SEQUENCE_SCENARIOS,
    SEQUENCE_LIMITATIONS,
    generateSequence,
  }, browser, retryQueueModule);
  return { elements, pendingFrames };
}

test("replay page explains generated data and its operating limits", () => {
  assert.match(pageMarkup, /src="\.\.\/backend\/sequence-scenarios\.js"/);
  assert.match(pageMarkup, /src="js\/trace-replay\.js"/);
  assert.doesNotMatch(pageMarkup, /<script>\s*[\s\S]*?<\/script>/);
  assert.match(pageMarkup, /does not access device sensors/);
  assert.match(pageMarkup, /inspect the data format and generated sensor patterns/);
  assert.match(pageMarkup, /does not calculate a LOW, REVIEW, HIGH or CRITICAL severity decision/);
});

test("replay renders the generated trace and updates plots when scrubbing", () => {
  const replay = createReplay();
  const { elements } = replay;

  assert.equal(elements.traceScenario.children.length, 6);
  assert.equal(elements.traceLabel.textContent, "Scenario: negative. Category: normal motion. Reference 104729.");
  assert.equal(elements.sampleTime.textContent, "0.00 s (sample 1/100)");
  assert.match(elements.traceEventMarkers.textContent, /Peak impact marker:/);
  assert.equal(elements.accelerationChart.children.some(({ attributes }) =>
    attributes.class === "trace-series trace-series-acceleration",
  ), true);
  assert.match(elements.speedChart.dataset.unit, /km\/h/);

  elements.traceScenario.value = "stagedImpact";
  elements.traceScenario.onchange();
  elements.tracePosition.value = "50";
  elements.tracePosition.oninput();

  assert.match(elements.traceLabel.textContent, /challenge. Category: staged impact profile./);
  assert.equal(elements.sampleTime.textContent, "5.00 s (sample 51/100)");
  assert.equal(elements.traceStatus.textContent, "Paused at the selected reading. Trace display only.");
  assert.equal(elements.orientationChart.children.some(({ attributes }) =>
    attributes.class === "trace-series trace-series-roll",
  ), true);
  assert.equal(elements.orientationChart.children.some(({ attributes }) =>
    attributes.class === "trace-series trace-series-pitch",
  ), true);
  assert.equal(elements.accelerationChart.children.some(({ attributes }) =>
    attributes.class === "trace-peak-marker",
  ), true);
  assert.equal(elements.speedChart.children.some(({ attributes }) =>
    attributes.class === "post-peak-stillness-window",
  ), true);
});

test("replay playback starts without running analysis and can be paused", () => {
  const replay = createReplay();
  const { elements, pendingFrames } = replay;

  elements.playTraceBtn.onclick();
  assert.equal(elements.playTraceBtn.disabled, true);
  assert.equal(elements.pauseTraceBtn.disabled, false);
  assert.match(elements.traceStatus.textContent, /No event classification is running/);
  assert.equal(pendingFrames.size, 1);

  elements.pauseTraceBtn.onclick();
  assert.equal(elements.playTraceBtn.disabled, false);
  assert.equal(elements.pauseTraceBtn.disabled, true);
  assert.equal(pendingFrames.size, 0);
});

test("replay explicitly posts the selected simulated trace and shows pattern-only output", async () => {
  let request;
  const replay = createReplay(async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      json: async () => ({
        analysis: {
          pattern: "staged_impact_like_pattern",
          features: { speedDropKph: 64.9 },
        },
        safety: {
          automatedDispatch: false,
          notificationSent: false,
          dataPersisted: false,
        },
      }),
    };
  });
  replay.elements.traceScenario.value = "stagedImpact";
  replay.elements.traceScenario.onchange();

  await replay.elements.analyzeTraceBtn.onclick();

  assert.equal(request.url, "http://localhost:3000/analyze-sequence");
  assert.equal(request.options.method, "POST");
  const submitted = JSON.parse(request.options.body);
  assert.equal(submitted.is_simulated, true);
  assert.equal(submitted.scenario_id, "stagedImpact");
  assert.match(replay.elements.sequenceAnalysisStatus.textContent, /staged_impact_like_pattern/);
  assert.match(replay.elements.sequenceAnalysisStatus.textContent, /No dispatch/);
  assert.match(replay.elements.sequenceAnalysisFeatures.textContent, /speedDropKph/);
  assert.equal(replay.elements.analyzeTraceBtn.disabled, false);
});

test("replay queues unavailable local sequence analysis without claiming a result", async () => {
  const replay = createReplay(async () => {
    throw new TypeError("fetch failed");
  });

  await replay.elements.analyzeTraceBtn.onclick();

  assert.match(replay.elements.sequenceAnalysisStatus.textContent, /analysis unavailable/);
  assert.match(replay.elements.sequenceAnalysisFeatures.textContent, /tried again when connectivity returns/);
  assert.match(replay.elements.sequenceAnalysisFeatures.textContent, /not saved across page reloads/);
  assert.equal(replay.elements.analyzeTraceBtn.disabled, false);
});
