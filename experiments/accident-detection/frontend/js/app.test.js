"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { createSample } = require("./simulated-monitor");
const { startCountdown } = require("./countdown");

const indexHtml = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const appScript = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");

test("demo page loads app behavior from the external JavaScript file", () => {
  assert.match(indexHtml, /<script src="js\/app\.js"><\/script>/);
  assert.doesNotMatch(indexHtml, /<script>\s*[\s\S]*?<\/script>/);
});

function createDemo() {
  const ids = [
    "idle", "countdown", "emergency", "scenarioSelect", "scenarioDescription",
    "startMonitorBtn", "stopMonitorBtn", "simulateBtn", "cancelSimulationBtn",
    "analyzeNowBtn", "resetBtn", "statusText", "monitorState", "sampleCount",
    "accelerationReading", "speedReading", "tiltReading", "timer", "emergencyStatus",
    "timeline", "resultLog",
  ];
  const elements = Object.fromEntries(ids.map((id) => {
    const classes = new Set();
    return [id, {
      classList: {
        add: (value) => classes.add(value),
        remove: (value) => classes.delete(value),
        contains: (value) => classes.has(value),
      },
      disabled: id === "simulateBtn",
      textContent: "",
      value: id === "scenarioSelect" ? "collision" : "",
      onclick: null,
      onchange: null,
    }];
  }));
  const intervals = new Map();
  const fetchCalls = [];
  let nextIntervalId = 0;
  const context = {
    document: { getElementById: (id) => elements[id] },
    navigator: {},
    RakshakDemoMonitor: { createSample },
    RakshakDemoCountdown: {
      startCountdown: (options) => startCountdown({
        ...options,
        setIntervalFn: context.setInterval,
        clearIntervalFn: context.clearInterval,
      }),
    },
    setInterval(callback, delay) {
      const id = ++nextIntervalId;
      intervals.set(id, { callback, delay, active: true });
      return id;
    },
    clearInterval(id) {
      const interval = intervals.get(id);
      if (interval) interval.active = false;
    },
    fetch: async (url, options) => {
      fetchCalls.push({ url, options });
      return {
        ok: true,
        json: async () => ({
          analysis: {
            severity: "REVIEW",
            confidence: 0.6,
            reasoning: "Synthetic reading; manual review only.",
            recommendedAction: "MANUAL_REVIEW",
            source: "rules",
          },
          safety: {
            automatedDispatch: false,
            notificationSent: false,
            confidenceNote: "Demonstration only.",
          },
        }),
      };
    },
    Date,
    Math,
  };
  context.window = context;
  vm.runInNewContext(appScript, context, { filename: "app.js" });

  return {
    elements,
    fetchCalls,
    intervals,
    latestIntervalId: () => nextIntervalId,
    tick(id) {
      const interval = intervals.get(id);
      if (interval?.active) interval.callback();
    },
  };
}

test("app.js wires explicit synthetic monitoring and starts with event simulation disabled", () => {
  const demo = createDemo();
  assert.equal(demo.elements.simulateBtn.disabled, true);

  demo.elements.startMonitorBtn.onclick();

  assert.equal(demo.elements.simulateBtn.disabled, false);
  assert.equal(demo.elements.monitorState.textContent, "Active — displaying synthetic demo fluctuations only.");
  assert.equal(demo.elements.sampleCount.textContent, "1");
  assert.equal(demo.fetchCalls.length, 0);
});

test("cancelling the incident countdown prevents an analysis request", () => {
  const demo = createDemo();
  demo.elements.startMonitorBtn.onclick();
  demo.elements.simulateBtn.onclick();
  const countdownId = demo.latestIntervalId();

  demo.elements.cancelSimulationBtn.onclick();
  demo.tick(countdownId);

  assert.equal(demo.intervals.get(countdownId).active, false);
  assert.match(demo.elements.statusText.textContent, /cancelled/i);
  assert.equal(demo.fetchCalls.length, 0);
});

test("the countdown sends one simulated local analysis request after completion", async () => {
  const demo = createDemo();
  demo.elements.startMonitorBtn.onclick();
  demo.elements.simulateBtn.onclick();
  const countdownId = demo.latestIntervalId();
  for (let second = 0; second < 10; second++) demo.tick(countdownId);
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(demo.fetchCalls.length, 1);
  assert.equal(demo.fetchCalls[0].url, "http://localhost:3000/analyze");
  assert.equal(demo.fetchCalls[0].options.method, "POST");
  const reading = JSON.parse(demo.fetchCalls[0].options.body);
  assert.equal(reading.is_simulated, true);
  assert.equal(demo.elements.emergencyStatus.textContent, "Simulation result: REVIEW — no services contacted");
  assert.equal(demo.elements.resultLog.textContent.includes("No alert was sent or dispatched."), true);
});

test("stopping monitoring while countdown is active cancels the analysis", () => {
  const demo = createDemo();
  demo.elements.startMonitorBtn.onclick();
  demo.elements.simulateBtn.onclick();
  const countdownId = demo.latestIntervalId();

  demo.elements.stopMonitorBtn.onclick();
  demo.tick(countdownId);

  assert.equal(demo.intervals.get(countdownId).active, false);
  assert.equal(demo.elements.simulateBtn.disabled, true);
  assert.equal(demo.fetchCalls.length, 0);
});
