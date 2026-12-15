"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  SEQUENCE_LIMITATIONS,
  SEQUENCE_SCENARIOS,
  generateSequence,
} = require("../../backend/sequence-scenarios");
const { createSequenceRetryQueue } = require("./sequence-retry-queue");

function createBrowser() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    emit(type) {
      return listeners.get(type)?.();
    },
    navigator: { onLine: true },
    removeEventListener(type) {
      listeners.delete(type);
    },
  };
}

function createQueue(options = {}) {
  return createSequenceRetryQueue({
    fetchImpl: options.fetchImpl ?? (async () => ({
      ok: true,
      json: async () => ({
        analysis: { pattern: "low_motion_pattern", features: {} },
        safety: {
          automatedDispatch: false,
          notificationSent: false,
          dataPersisted: false,
        },
      }),
    })),
    sequenceModule: {
      SEQUENCE_LIMITATIONS,
      SEQUENCE_SCENARIOS,
      generateSequence,
    },
    browser: options.browser,
    onState: options.onState,
  });
}

test("offline simulated traces stay in memory and replay automatically on reconnect", async () => {
  const browser = createBrowser();
  const events = [];
  let fetchCalls = 0;
  const queue = createQueue({
    browser,
    onState: (event) => events.push(event),
    fetchImpl: async () => {
      fetchCalls++;
      return {
        ok: true,
        json: async () => ({
          analysis: { pattern: "staged_impact_like_pattern", features: { peakJerkMps3: 4 } },
          safety: {
            automatedDispatch: false,
            notificationSent: false,
            dataPersisted: false,
          },
        }),
      };
    },
  });
  queue.attach();
  browser.navigator.onLine = false;

  const submission = await queue.submit(generateSequence("stagedImpact"));

  assert.equal(submission.status, "queued");
  assert.equal(queue.pendingCount, 1);
  assert.equal(fetchCalls, 0);

  browser.navigator.onLine = true;
  await browser.emit("online");

  assert.equal(queue.pendingCount, 0);
  assert.equal(fetchCalls, 1);
  assert.equal(events.at(-1).type, "sent");
  assert.equal(events.at(-1).result.analysis.pattern, "staged_impact_like_pattern");
});

test("network failures remain queued until the online replay succeeds", async () => {
  const browser = createBrowser();
  const events = [];
  let fetchCalls = 0;
  const queue = createQueue({
    browser,
    onState: (event) => events.push(event),
    fetchImpl: async () => {
      fetchCalls++;
      if (fetchCalls === 1) throw new TypeError("connection refused");
      return {
        ok: true,
        json: async () => ({
          analysis: { pattern: "low_motion_pattern", features: {} },
          safety: {
            automatedDispatch: false,
            notificationSent: false,
            dataPersisted: false,
          },
        }),
      };
    },
  });
  queue.attach();

  assert.equal((await queue.submit(generateSequence("normalMotion"))).status, "queued");
  assert.equal(queue.pendingCount, 1);
  await browser.emit("online");

  assert.equal(fetchCalls, 2);
  assert.equal(queue.pendingCount, 0);
  assert.equal(events.at(-1).type, "sent");
});

test("queue refuses non-simulated payloads and does not persist sequence data", async () => {
  const queue = createQueue();
  const sequence = generateSequence("normalMotion");
  sequence.is_simulated = false;

  await assert.rejects(() => queue.submit(sequence), /explicitly simulated/);
  assert.equal(queue.pendingCount, 0);
});
