"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { SEQUENCE_SCENARIOS, generateSequence } = require("../../backend/sequence-scenarios");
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

function createReplay() {
  const ids = [
    "traceScenario",
    "traceDescription",
    "traceLabel",
    "playTraceBtn",
    "pauseTraceBtn",
    "downloadTraceBtn",
    "tracePosition",
    "traceStatus",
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
    requestAnimationFrame(callback) {
      const id = ++nextFrameId;
      pendingFrames.set(id, callback);
      return id;
    },
  };
  initialize(document, { SEQUENCE_SCENARIOS, generateSequence }, browser);
  return { elements, pendingFrames };
}

test("replay page uses external local scripts and labels the synthetic-only limits", () => {
  assert.match(pageMarkup, /src="\.\.\/backend\/sequence-scenarios\.js"/);
  assert.match(pageMarkup, /src="js\/trace-replay\.js"/);
  assert.doesNotMatch(pageMarkup, /<script>\s*[\s\S]*?<\/script>/);
  assert.match(pageMarkup, /does not access device sensors, call the backend, classify events/);
  assert.match(pageMarkup, /no LOW, REVIEW, HIGH, or CRITICAL decision is calculated/);
});

test("replay renders the generated trace and updates plots when scrubbing", () => {
  const replay = createReplay();
  const { elements } = replay;

  assert.equal(elements.traceScenario.children.length, 6);
  assert.equal(elements.traceLabel.textContent, "Synthetic label: negative · normal motion · seed 104729");
  assert.equal(elements.sampleTime.textContent, "0.00 s (sample 1/100)");
  assert.equal(elements.accelerationChart.children.some(({ attributes }) =>
    attributes.class === "trace-series trace-series-acceleration",
  ), true);
  assert.match(elements.speedChart.dataset.unit, /km\/h/);

  elements.traceScenario.value = "stagedImpact";
  elements.traceScenario.onchange();
  elements.tracePosition.value = "50";
  elements.tracePosition.oninput();

  assert.match(elements.traceLabel.textContent, /challenge · staged impact profile/);
  assert.equal(elements.sampleTime.textContent, "5.00 s (sample 51/100)");
  assert.equal(elements.traceStatus.textContent, "Paused at selected sample — descriptive trace only.");
  assert.equal(elements.orientationChart.children.some(({ attributes }) =>
    attributes.class === "trace-series trace-series-roll",
  ), true);
  assert.equal(elements.orientationChart.children.some(({ attributes }) =>
    attributes.class === "trace-series trace-series-pitch",
  ), true);
});

test("replay playback starts without running analysis and can be paused", () => {
  const replay = createReplay();
  const { elements, pendingFrames } = replay;

  elements.playTraceBtn.onclick();
  assert.equal(elements.playTraceBtn.disabled, true);
  assert.equal(elements.pauseTraceBtn.disabled, false);
  assert.match(elements.traceStatus.textContent, /no event classification is running/);
  assert.equal(pendingFrames.size, 1);

  elements.pauseTraceBtn.onclick();
  assert.equal(elements.playTraceBtn.disabled, false);
  assert.equal(elements.pauseTraceBtn.disabled, true);
  assert.equal(pendingFrames.size, 0);
});
