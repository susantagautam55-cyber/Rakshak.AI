"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseCommand, runCommand } = require("./review-workflow");
const { enqueueReview } = require("./review-queue");

test("review commands validate input before querying", async () => {
  const pool = { query() { throw new Error("Unexpected query"); } };
  assert.deepEqual(parseCommand(["list"]), { command: "list", status: "pending", limit: 50 });
  assert.deepEqual(parseCommand(["list", "approved", "10"]), { command: "list", status: "approved", limit: 10 });
  for (const args of [[], ["list", "pending", "101"], ["get", "0"], ["decide", "1", "", "approved", "reason"], ["decide", "1", "operator", "pending", "reason"]]) {
    await assert.rejects(runCommand(pool, args));
  }
});

test("review workflow lists, reads and records a manual decision", {
  skip: !process.env.TEST_DATABASE_URL
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, "002_review_queue.sql"), "utf8"));
    const { id } = await enqueueReview(pool, {
      topic: "workflow-test", partition: 0, offset: "0", payload: "synthetic", classification: "invalid"
    });
    const pending = await runCommand(pool, ["list", "pending", "100"]);
    assert.ok(pending.some(item => item.id === id));
    const item = await runCommand(pool, ["get", id]);
    assert.equal(item.payload, "synthetic");
    await runCommand(pool, ["decide", id, "test-operator", "rejected", "Synthetic review"]);
    const decided = await runCommand(pool, ["get", id]);
    assert.equal(decided.status, "rejected");
    assert.equal(decided.reason, "Synthetic review");
    await assert.rejects(runCommand(pool, ["decide", id, "test-operator", "approved", "Second decision"]), /already decided/);
  } finally {
    await pool.end();
  }
});
