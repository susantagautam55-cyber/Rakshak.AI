import test from "node:test";
import assert from "node:assert/strict";
import { processBloodMessage } from "../src/notifications/blood-message.js";

const event = {
  eventId: "event-1",
  eventType: "healthcare.blood.request.submitted",
  schemaVersion: 1,
  aggregateId: "request-1",
  payload: { requestId: "request-1" }
};

function message(value, key = "request-1") {
  return { key: Buffer.from(key), value: Buffer.from(JSON.stringify(value)) };
}

test("message adapter passes valid events to the consumer", async () => {
  const result = await processBloodMessage({}, message(event), async () => []);
  assert.deepEqual(result, { created: 0, existing: 0 });
});

test("message adapter rejects invalid JSON and mismatched keys", async () => {
  const resolve = async () => [];
  await assert.rejects(processBloodMessage({}, { value: Buffer.from("{") }, resolve), /INVALID_MESSAGE/);
  await assert.rejects(processBloodMessage({}, message(event, "other"), resolve), /INVALID_MESSAGE_KEY/);
});

test("message adapter rejects unknown versions", async () => {
  await assert.rejects(processBloodMessage({}, message({ ...event, schemaVersion: 2 }), async () => []), /INVALID_EVENT/);
});
