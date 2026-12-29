import test from "node:test";
import assert from "node:assert/strict";
import { createBloodEventWorker } from "../src/events/blood-worker.js";

function fixture(fail = false) {
  const calls = [];
  const producer = {
    async connect() { calls.push("producer.connect"); },
    async disconnect() { calls.push("producer.disconnect"); },
    async send() {}
  };
  const consumer = {
    async connect() { calls.push("consumer.connect"); if (fail) throw new Error("connect failed"); },
    async disconnect() { calls.push("consumer.disconnect"); },
    async subscribe() { calls.push("subscribe"); },
    async run() { calls.push("run"); },
    async commitOffsets() {}
  };
  const kafka = {
    producer() { return producer; },
    consumer({ groupId }) { assert.equal(groupId, "test-group"); return consumer; }
  };
  const bloodOutboxPool = { async connect() {} };
  const notificationWorkerPool = { async connect() {} };
  return {
    calls,
    options: {
      kafka, bloodOutboxPool, notificationWorkerPool,
      topic: "healthcare.blood", groupId: "test-group",
      resolveRecipients: async () => []
    }
  };
}

test("worker starts and stops both connections", async () => {
  const { calls, options } = fixture();
  const worker = await createBloodEventWorker(options);
  assert.deepEqual(calls, ["producer.connect", "consumer.connect", "subscribe", "run"]);
  await worker.stop();
  await worker.stop();
  assert.deepEqual(calls.slice(-2), ["consumer.disconnect", "producer.disconnect"]);
  await assert.rejects(worker.publishBatch(), /WORKER_STOPPED/);
});

test("worker cleans up producer when consumer connection fails", async () => {
  const { calls, options } = fixture(true);
  await assert.rejects(createBloodEventWorker(options), /connect failed/);
  assert.deepEqual(calls, ["producer.connect", "consumer.connect", "producer.disconnect"]);
});

test("worker requires an explicit topic and group", async () => {
  const { options } = fixture();
  await assert.rejects(createBloodEventWorker({ ...options, groupId: "" }), /INVALID_WORKER_CONFIG/);
});

test("worker requires separate blood outbox and notification pools", async () => {
  const { options } = fixture();
  await assert.rejects(
    createBloodEventWorker({ ...options, notificationWorkerPool: options.bloodOutboxPool }),
    /INVALID_WORKER_CONFIG/
  );
});
