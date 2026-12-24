"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { consumeRaw } = require("./durable-worker-consumer");
const { MAX_PAYLOAD_BYTES } = require("./review-validation");

const event = {
  schemaVersion: 1,
  isSimulated: true,
  id: "raw-event-1",
  deviceId: "demo-device",
  timestamp: "2026-01-01T00:00:00Z",
  kind: "impact"
};
const validBuffer = () => Buffer.from(JSON.stringify(event));

test("rejects malformed Kafka source positions before storage or acknowledgement", async () => {
  let accessed = false;
  let acknowledged = false;
  const pool = { async connect() { accessed = true; throw new Error("Unexpected storage access"); } };
  const commitOffsets = async () => { acknowledged = true; };
  const invalid = [
    { partition: -1, offset: "7" },
    { partition: 1.5, offset: "7" },
    { partition: 2147483648, offset: "7" },
    { partition: 0, offset: "-1" },
    { partition: 0, offset: "01" },
    { partition: 0, offset: "9223372036854775808" }
  ];

  for (const source of invalid) {
    await assert.rejects(consumeRaw({
      pool,
      partition: source.partition,
      message: { offset: source.offset, value: validBuffer() },
      commitOffsets
    }));
  }
  assert.equal(accessed, false);
  assert.equal(acknowledged, false);
});

test("rejects missing, non-Buffer, oversized and invalid UTF-8 payloads before storage", async () => {
  let accessed = false;
  let acknowledged = false;
  const pool = { async connect() { accessed = true; throw new Error("Unexpected storage access"); } };
  const commitOffsets = async () => { acknowledged = true; };
  const invalidMessages = [
    null,
    { offset: "7", value: null },
    { offset: "7", value: JSON.stringify(event) },
    { offset: "7", value: Buffer.alloc(MAX_PAYLOAD_BYTES + 1) },
    { offset: "7", value: Buffer.from([0xc3, 0x28]) }
  ];

  for (const message of invalidMessages) {
    await assert.rejects(consumeRaw({ pool, partition: 0, message, commitOffsets }));
  }
  assert.equal(accessed, false);
  assert.equal(acknowledged, false);
});

test("requires an offset acknowledgement handler before storage access", async () => {
  let accessed = false;
  const pool = { async connect() { accessed = true; throw new Error("Unexpected storage access"); } };
  await assert.rejects(consumeRaw({
    pool,
    partition: 0,
    message: { offset: "7", value: validBuffer() }
  }), /Missing offset acknowledgement handler/);
  assert.equal(accessed, false);
});

test("database failure does not acknowledge the raw Kafka message", async () => {
  let acknowledged = false;
  const pool = { async connect() { throw new Error("database unavailable"); } };
  await assert.rejects(consumeRaw({
    pool,
    partition: 0,
    message: { offset: "7", value: validBuffer() },
    commitOffsets: async () => { acknowledged = true; }
  }), /database unavailable/);
  assert.equal(acknowledged, false);
});

test("invalid synthetic event JSON does not access storage or acknowledge", async () => {
  let accessed = false;
  let acknowledged = false;
  const pool = { async connect() { accessed = true; throw new Error("Unexpected storage access"); } };
  await assert.rejects(consumeRaw({
    pool,
    partition: 0,
    message: { offset: "7", value: Buffer.from(JSON.stringify({ ...event, isSimulated: false })) },
    commitOffsets: async () => { acknowledged = true; }
  }), /Invalid synthetic event/);
  assert.equal(accessed, false);
  assert.equal(acknowledged, false);
});
