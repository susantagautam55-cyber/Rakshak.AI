"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { queueCandidate } = require("./candidate-review");
const { MAX_PAYLOAD_BYTES } = require("./review-validation");

const candidate = {
  schemaVersion: 1, isSimulated: true, id: "event-1", deviceId: "device-1",
  timestamp: "2026-01-01T00:00:00Z", kind: "impact",
  stage: "incident_candidate", status: "manual_review"
};

test("candidate is committed to the queue before acknowledging", async () => {
  const calls = [];
  const client = {
    async query(sql, values) {
      calls.push(sql.trim().split(/\s+/)[0]);
      if (sql.includes("INSERT INTO")) {
        assert.deepEqual(values, ["incidents", 2, "9", JSON.stringify(candidate), "manual_review"]);
        return { rowCount: 1, rows: [{ id: "1" }] };
      }
      return { rows: [] };
    },
    release() { calls.push("release"); }
  };
  const result = await queueCandidate({
    pool: { async connect() { return client; } },
    message: { value: Buffer.from(JSON.stringify(candidate)), offset: "9" },
    partition: 2,
    async commitOffsets(offsets) {
      calls.push("ack");
      assert.deepEqual(offsets, [{ topic: "incidents", partition: 2, offset: "10" }]);
    }
  });
  assert.deepEqual(result, { id: "1", duplicate: false });
  assert.deepEqual(calls, ["BEGIN", "INSERT", "COMMIT", "release", "ack"]);
});

test("invalid candidates and database failures never acknowledge", async () => {
  let acknowledged = false;
  const commitOffsets = async () => { acknowledged = true; };
  await assert.rejects(queueCandidate({
    pool: {}, message: { value: Buffer.from(JSON.stringify({ ...candidate, isSimulated: false })), offset: "0" },
    partition: 0, commitOffsets
  }));
  const client = {
    async query(sql) {
      if (sql.includes("INSERT INTO")) throw new Error("Database failure");
      return { rows: [] };
    },
    release() {}
  };
  await assert.rejects(queueCandidate({
    pool: { async connect() { return client; } },
    message: { value: Buffer.from(JSON.stringify(candidate)), offset: "0" }, partition: 0, commitOffsets
  }), /Database failure/);
  assert.equal(acknowledged, false);
});

test("oversized, invalid UTF-8 and malformed Kafka metadata are rejected before storage", async () => {
  let connected = false;
  let acknowledged = false;
  const pool = { async connect() { connected = true; throw new Error("Unexpected database connection"); } };
  const commitOffsets = async () => { acknowledged = true; };
  const valid = Buffer.from(JSON.stringify(candidate));
  const invalid = [
    { message: { value: Buffer.alloc(MAX_PAYLOAD_BYTES + 1), offset: "0" }, partition: 0 },
    { message: { value: Buffer.from([0xc3, 0x28]), offset: "0" }, partition: 0 },
    { message: { value: valid, offset: "9223372036854775808" }, partition: 0 },
    { message: { value: valid, offset: "01" }, partition: 0 },
    { message: { value: valid, offset: "0" }, partition: -1 },
    { message: { value: valid, offset: "0" }, partition: 2147483648 },
    { message: { value: valid, offset: "0" }, partition: 0, commitOffsets: undefined }
  ];
  for (const input of invalid) {
    await assert.rejects(queueCandidate({ pool, commitOffsets, ...input }));
  }
  await assert.rejects(queueCandidate({
    pool, message: { value: JSON.stringify(candidate), offset: "0" }, partition: 0, commitOffsets
  }), /Invalid candidate message/);
  assert.equal(connected, false);
  assert.equal(acknowledged, false);
});
