"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { enqueueReview, decideReview } = require("./review-queue");
const { getReview } = require("./review-reader");
const { MAX_PAYLOAD_BYTES } = require("./review-validation");

test("review queue rejects malformed and oversized input before opening a transaction", async () => {
  const pool = { connect() { throw new Error("unexpected connection"); }, query() { throw new Error("unexpected query"); } };
  const input = { topic: "incidents", partition: 0, offset: "0", payload: "{}", classification: "manual_review" };
  const invalid = [
    { partition: -1 },
    { partition: 2147483648 },
    { offset: "01" },
    { offset: "-1" },
    { offset: "9223372036854775808" },
    { topic: " incidents" },
    { topic: "invalid/topic" },
    { topic: "." },
    { topic: ".." },
    { topic: "x".repeat(250) },
    { classification: "x".repeat(65) },
    { payload: "" },
    { payload: "x".repeat(MAX_PAYLOAD_BYTES + 1) },
    { payload: "bad\0payload" }
  ];
  for (const change of invalid) {
    await assert.rejects(enqueueReview(pool, { ...input, ...change }), /Invalid/);
  }
  await assert.rejects(decideReview(pool, { id: "1", reviewer: "operator", reason: "test", decision: "replay" }), /Invalid/);
  await assert.rejects(decideReview(pool, { id: "9223372036854775808", reviewer: "operator", reason: "test", decision: "approved" }), /Invalid/);
  await assert.rejects(decideReview(pool, { id: "1", reviewer: " operator", reason: "test", decision: "approved" }), /Invalid/);
  await assert.rejects(decideReview(pool, { id: "1", reviewer: "operator", reason: "line\nbreak", decision: "approved" }), /Invalid/);
  await assert.rejects(decideReview(pool, { id: "1", reviewer: "x".repeat(121), reason: "test", decision: "approved" }), /Invalid/);
  await assert.rejects(getReview(pool, "99999999999999999999"), /Invalid id/);
});

test("synthetic review persistence, schema limits and concurrent decisions", {
  skip: !process.env.TEST_DATABASE_URL
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, "002_review_queue.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "003_review_queue_limits.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "004_review_queue_kafka_topic_names.sql"), "utf8"));
    const input = { topic: "review-test", partition: 0, offset: "9007199254740993", payload: "{\"sample\":true}", classification: "conflict" };
    const results = await Promise.all([enqueueReview(pool, input), enqueueReview(pool, input)]);
    assert.equal(results.filter(x => x.duplicate).length, 1);
    assert.equal(results[0].id, results[1].id);
    await assert.rejects(enqueueReview(pool, { ...input, payload: "different" }), /Conflicting/);
    for (const invalidTopic of ["invalid/topic", ".", ".."]) {
      await assert.rejects(pool.query(
        "INSERT INTO synthetic_review_items (source_topic,source_partition,source_offset,payload,classification) VALUES ($1,0,'0',$2,'manual_review')",
        [invalidTopic, "{}"]
      ), /check constraint/i);
    }
    await assert.rejects(pool.query(
      "INSERT INTO synthetic_review_items (source_topic,source_partition,source_offset,payload,classification) VALUES ('incidents',0,'9223372036854775808','{}','manual_review')"
    ), /check constraint/i);
    await assert.rejects(pool.query(
      "INSERT INTO synthetic_review_items (source_topic,source_partition,source_offset,payload,classification) VALUES ('incidents',0,'1',$1,'manual_review')",
      ["x".repeat(MAX_PAYLOAD_BYTES + 1)]
    ), /check constraint/i);
    const id = results[0].id;
    const decision = { id, reviewer: "synthetic-operator", decision: "approved", reason: "synthetic test" };
    const decisions = await Promise.allSettled([decideReview(pool, decision), decideReview(pool, decision)]);
    assert.equal(decisions.filter(x => x.status === "fulfilled").length, 1);
    assert.equal(decisions.filter(x => x.status === "rejected").length, 1);
    const row = await pool.query("SELECT payload,status FROM synthetic_review_items WHERE id=$1", [id]);
    assert.equal(row.rows[0].payload, input.payload);
    assert.equal(row.rows[0].status, "approved");
    const history = await pool.query("SELECT count(*) AS n FROM synthetic_review_decisions WHERE item_id=$1", [id]);
    assert.equal(Number(history.rows[0].n), 1);
    const schemaLimitItem = await enqueueReview(pool, {
      topic: "review-schema-limit", partition: 0, offset: "0", payload: "{}", classification: "manual_review"
    });
    await assert.rejects(pool.query(
      "INSERT INTO synthetic_review_decisions (item_id,reviewer,decision,reason) VALUES ($1,$2,'rejected','reason')",
      [schemaLimitItem.id, "x".repeat(121)]
    ), /check constraint/i);
  } finally { await pool.end(); }
});
