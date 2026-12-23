"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { queueCandidate } = require("./candidate-review");
const { decideReview } = require("./review-queue");

test("candidate review survives acknowledgement failure and redelivery", {
  skip: !process.env.TEST_DATABASE_URL
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const candidate = {
    schemaVersion: 1, isSimulated: true, id: "review-integration-1",
    deviceId: "device-1", timestamp: "2026-01-01T00:00:00Z",
    kind: "impact", stage: "incident_candidate", status: "manual_review"
  };
  const message = { value: Buffer.from(JSON.stringify(candidate)), offset: "9007199254740993" };
  let acknowledgements = 0;
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, "002_review_queue.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "003_review_queue_limits.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "004_review_queue_kafka_topic_names.sql"), "utf8"));
    await assert.rejects(queueCandidate({
      pool, message, partition: 17,
      async commitOffsets() { throw new Error("Acknowledgement failed"); }
    }), /Acknowledgement failed/);
    const result = await queueCandidate({
      pool, message, partition: 17,
      async commitOffsets(offsets) {
        acknowledgements++;
        assert.deepEqual(offsets, [{ topic: "incidents", partition: 17, offset: "9007199254740994" }]);
      }
    });
    assert.equal(result.duplicate, true);
    assert.equal(acknowledgements, 1);
    const rows = await pool.query(
      "SELECT id,payload,status FROM synthetic_review_items WHERE source_topic=$1 AND source_partition=$2 AND source_offset=$3",
      ["incidents", 17, message.offset]
    );
    assert.equal(rows.rowCount, 1);
    assert.equal(rows.rows[0].id, result.id);
    assert.equal(rows.rows[0].payload, message.value.toString());
    assert.equal(rows.rows[0].status, "pending");
    await assert.rejects(queueCandidate({
      pool, partition: 17,
      message: { ...message, value: Buffer.from(JSON.stringify({ ...candidate, id: "different" })) },
      async commitOffsets() { acknowledgements++; }
    }), /Conflicting/);
    assert.equal(acknowledgements, 1);
    await decideReview(pool, {
      id: result.id, reviewer: "synthetic-operator", decision: "rejected", reason: "Synthetic test"
    });
    const history = await pool.query(
      "SELECT decision FROM synthetic_review_decisions WHERE item_id=$1", [result.id]
    );
    assert.equal(history.rowCount, 1);
    assert.equal(history.rows[0].decision, "rejected");
  } finally {
    await pool.end();
  }
});
