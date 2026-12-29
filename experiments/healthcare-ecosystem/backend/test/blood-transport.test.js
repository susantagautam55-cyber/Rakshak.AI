import test from "node:test";
import assert from "node:assert/strict";
import { createBloodEventPublisher, createBloodEventHandler } from "../src/events/blood-transport.js";

const event = {
  eventId: "event-1",
  eventType: "healthcare.blood.request.submitted",
  schemaVersion: 1,
  aggregateId: "request-1",
  payload: { requestId: "request-1" }
};

test("publisher sends the stable event and request key to the selected topic", async () => {
  const sent = [];
  const publish = createBloodEventPublisher({ send: async record => sent.push(record) }, "healthcare.blood");
  await publish(event);
  await publish(event);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].topic, "healthcare.blood");
  assert.equal(sent[0].messages[0].key, event.aggregateId);
  assert.deepEqual(JSON.parse(sent[0].messages[0].value), event);
  assert.deepEqual(sent[0], sent[1]);
});

test("publisher propagates transport failures", async () => {
  const publish = createBloodEventPublisher({ send: async () => { throw new Error("unavailable"); } }, "healthcare.blood");
  await assert.rejects(publish(event), /unavailable/);
});

test("handler processes a message through the existing consumer", async () => {
  const handle = createBloodEventHandler({}, async () => []);
  const result = await handle({ message: { key: Buffer.from(event.aggregateId), value: Buffer.from(JSON.stringify(event)) } });
  assert.deepEqual(result, { created: 0, existing: 0 });
});
