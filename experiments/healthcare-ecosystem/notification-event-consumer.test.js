"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { decodeEvent } = require("./notification-event-consumer");

function makeEvent() {
  return {
    schemaVersion: 1,
    eventId: "a".repeat(64),
    eventType: "healthcare.notification.queued",
    occurredAt: "2026-12-24T00:00:00.000Z",
    isSimulated: true,
    data: {
      messageId: "synthetic-message",
      recipientId: "synthetic-recipient",
      channel: "push",
      priority: "urgent",
      template: "blood.request"
    }
  };
}

function makeMessage(event = makeEvent(), overrides = {}) {
  return {
    topic: "healthcare.notifications",
    partition: 0,
    message: {
      key: Buffer.from(event.eventId),
      value: Buffer.from(JSON.stringify(event)),
      offset: "0",
      ...overrides
    }
  };
}

test("valid healthcare notification event is decoded without changing its payload", () => {
  const event = makeEvent();
  assert.deepEqual(decodeEvent(makeMessage(event)), event);
});

test("unknown envelope and routing fields are rejected", () => {
  const extraEnvelopeField = { ...makeEvent(), patientRecord: "not allowed" };
  const extraRoutingField = { ...makeEvent(), data: { ...makeEvent().data, patientNotes: "not allowed" } };
  assert.throws(() => decodeEvent(makeMessage(extraEnvelopeField)), /unexpected healthcare event fields/i);
  assert.throws(() => decodeEvent(makeMessage(extraRoutingField)), /unexpected healthcare event fields/i);
});

test("invalid UTF-8, malformed JSON and oversized values are rejected", () => {
  assert.throws(() => decodeEvent(makeMessage(makeEvent(), { value: Buffer.from([0xff, 0xfe]) })), /valid UTF-8/i);
  assert.throws(() => decodeEvent(makeMessage(makeEvent(), { value: Buffer.from("{") })), /valid JSON/i);
  assert.throws(() => decodeEvent(makeMessage(makeEvent(), { value: Buffer.alloc(65537, 65) })), /event size/i);
});

test("topic, partition, offset and Kafka key must be valid", () => {
  const valid = makeMessage();
  assert.throws(() => decodeEvent({ ...valid, topic: "incidents" }), /unexpected healthcare event topic/i);
  assert.throws(() => decodeEvent({ ...valid, partition: -1 }), /invalid Kafka partition/i);
  assert.throws(() => decodeEvent({ ...valid, partition: 2147483648 }), /invalid Kafka partition/i);
  assert.throws(() => decodeEvent(makeMessage(makeEvent(), { offset: "-1" })), /invalid Kafka offset/i);
  assert.throws(() => decodeEvent(makeMessage(makeEvent(), { offset: "9223372036854775808" })), /exceeds PostgreSQL BIGINT/i);
  assert.throws(() => decodeEvent(makeMessage(makeEvent(), { key: Buffer.from("different") })), /key does not match/i);
});

test("simulation marker, schema version and priority policy are enforced", () => {
  assert.throws(() => decodeEvent(makeMessage({ ...makeEvent(), isSimulated: false })), /unsupported healthcare event contract/i);
  assert.throws(() => decodeEvent(makeMessage({ ...makeEvent(), schemaVersion: 2 })), /unsupported healthcare event contract/i);
  const invalidPriority = { ...makeEvent(), data: { ...makeEvent().data, priority: "routine" } };
  assert.throws(() => decodeEvent(makeMessage(invalidPriority)), /priority does not match/i);
});

test("message IDs, recipients, channels, templates and timestamps are validated", () => {
  const invalidRecipient = { ...makeEvent(), data: { ...makeEvent().data, recipientId: " " } };
  const invalidChannel = { ...makeEvent(), data: { ...makeEvent().data, channel: "carrier-pigeon" } };
  const invalidTemplate = { ...makeEvent(), data: { ...makeEvent().data, template: "unknown.template" } };
  const invalidTime = { ...makeEvent(), occurredAt: "not-a-time" };
  assert.throws(() => decodeEvent(makeMessage(invalidRecipient)), /routing metadata/i);
  assert.throws(() => decodeEvent(makeMessage(invalidChannel)), /unsupported healthcare event channel/i);
  assert.throws(() => decodeEvent(makeMessage(invalidTemplate)), /unknown message type/i);
  assert.throws(() => decodeEvent(makeMessage(invalidTime)), /timestamp is invalid/i);
});
