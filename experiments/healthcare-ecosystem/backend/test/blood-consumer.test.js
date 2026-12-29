import test from "node:test";
import assert from "node:assert/strict";
import { startBloodEventConsumer } from "../src/events/blood-consumer.js";

const event = {
  eventId: "event-1",
  eventType: "healthcare.blood.request.submitted",
  schemaVersion: 1,
  aggregateId: "request-1",
  payload: { requestId: "request-1" }
};

function createConsumer() {
  return {
    offsets: [],
    async subscribe(options) { this.subscription = options; },
    async run(options) { this.options = options; },
    async commitOffsets(offsets) { this.offsets.push(...offsets); }
  };
}

function record(value = event) {
  return {
    topic: "healthcare.blood",
    partition: 0,
    message: { key: Buffer.from("request-1"), value: Buffer.from(JSON.stringify(value)), offset: "9007199254740993" }
  };
}

test("consumer commits the next offset after processing", async () => {
  const consumer = createConsumer();
  await startBloodEventConsumer(consumer, "healthcare.blood", {}, async () => []);
  assert.deepEqual(consumer.subscription, { topic: "healthcare.blood", fromBeginning: true });
  assert.equal(consumer.options.autoCommit, false);
  await consumer.options.eachMessage(record());
  assert.deepEqual(consumer.offsets, [{ topic: "healthcare.blood", partition: 0, offset: "9007199254740994" }]);
});

test("consumer does not commit failed processing", async () => {
  const consumer = createConsumer();
  await startBloodEventConsumer(consumer, "healthcare.blood", {}, async () => []);
  await assert.rejects(consumer.options.eachMessage(record({ ...event, schemaVersion: 2 })), /INVALID_EVENT/);
  assert.deepEqual(consumer.offsets, []);
});

test("consumer rejects unexpected topics without committing", async () => {
  const consumer = createConsumer();
  await startBloodEventConsumer(consumer, "healthcare.blood", {}, async () => []);
  await assert.rejects(consumer.options.eachMessage({ ...record(), topic: "other" }), /UNEXPECTED_TOPIC/);
  assert.deepEqual(consumer.offsets, []);
});

test("a failed recipient lookup can be retried before committing", async () => {
  const consumer = createConsumer();
  let attempts = 0;
  await startBloodEventConsumer(consumer, "healthcare.blood", {}, async () => {
    attempts++;
    if (attempts === 1) throw new Error("directory unavailable");
    return [];
  });
  await assert.rejects(consumer.options.eachMessage(record()), /directory unavailable/);
  assert.deepEqual(consumer.offsets, []);
  await consumer.options.eachMessage(record());
  assert.equal(attempts, 2);
  assert.deepEqual(consumer.offsets, [
    { topic: "healthcare.blood", partition: 0, offset: "9007199254740994" }
  ]);
});
