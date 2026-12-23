"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

test("isolated review consumer stores and acknowledges a synthetic candidate", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 150000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const kafka = new Kafka({ clientId: "review-test", brokers: process.env.TEST_KAFKA_BROKERS.split(",") });
  const admin = kafka.admin();
  const producer = kafka.producer();
  const candidate = {
    schemaVersion: 1, isSimulated: true, id: "review-" + randomUUID(),
    deviceId: "demo-device", timestamp: "2026-01-01T00:00:00Z",
    kind: "impact", stage: "incident_candidate", status: "manual_review"
  };
  let child;
  let stopped;
  let output = "";
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, "002_review_queue.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "003_review_queue_limits.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "004_review_queue_kafka_topic_names.sql"), "utf8"));
    await admin.connect();
    await admin.createTopics({ waitForLeaders: true, topics: [{ topic: "incidents", numPartitions: 1, replicationFactor: 1 }] });
    await producer.connect();
    const sent = await producer.send({ topic: "incidents", messages: [{ key: candidate.id, value: JSON.stringify(candidate) }] });
    const offset = sent[0].baseOffset;
    child = spawn(process.execPath, [path.join(__dirname, "review-consumer.js")], {
      env: { ...process.env, SYNTHETIC_DATABASE_URL: process.env.TEST_DATABASE_URL, KAFKA_BROKERS: process.env.TEST_KAFKA_BROKERS },
      stdio: ["ignore", "pipe", "pipe"]
    });
    child.stdout.on("data", data => { output += data; });
    child.stderr.on("data", data => { output += data; });
    stopped = new Promise((resolve, reject) => { child.once("exit", resolve); child.once("error", reject); });
    const deadline = Date.now() + 60000;
    let stored = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error("Consumer exited: " + output);
      const rows = await pool.query(
        "SELECT payload,status FROM synthetic_review_items WHERE source_topic=$1 AND source_partition=0 AND source_offset=$2",
        ["incidents", offset]
      );
      const offsets = await admin.fetchOffsets({ groupId: "rakshak-synthetic-review-v1", topics: ["incidents"] });
      const committed = offsets[0]?.partitions.find(p => p.partition === 0);
      if (rows.rowCount && committed && BigInt(committed.offset) > BigInt(offset)) {
        assert.equal(rows.rows[0].payload, JSON.stringify(candidate));
        assert.equal(rows.rows[0].status, "pending");
        stored = true;
        break;
      }
      await delay(250);
    }
    assert.ok(stored, "Candidate was not stored and acknowledged");

    child.kill("SIGTERM");
    const stoppedCleanly = await Promise.race([stopped.then(() => true), delay(3000).then(() => false)]);
    if (!stoppedCleanly) { child.kill("SIGKILL"); await stopped; }
    const next = { ...candidate, id: "review-" + randomUUID() };
    const nextSent = await producer.send({ topic: "incidents", messages: [{ key: next.id, value: JSON.stringify(next) }] });
    const nextOffset = nextSent[0].baseOffset;
    child = spawn(process.execPath, [path.join(__dirname, "review-consumer.js")], {
      env: { ...process.env, SYNTHETIC_DATABASE_URL: process.env.TEST_DATABASE_URL, KAFKA_BROKERS: process.env.TEST_KAFKA_BROKERS },
      stdio: ["ignore", "pipe", "pipe"]
    });
    child.stdout.on("data", data => { output += data; });
    child.stderr.on("data", data => { output += data; });
    stopped = new Promise((resolve, reject) => { child.once("exit", resolve); child.once("error", reject); });
    const restartDeadline = Date.now() + 65000;
    let resumed = false;
    while (Date.now() < restartDeadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error("Restarted consumer exited: " + output);
      const rows = await pool.query(
        "SELECT payload,status FROM synthetic_review_items WHERE source_topic=$1 AND source_partition=0 AND source_offset=$2",
        ["incidents", nextOffset]
      );
      const offsets = await admin.fetchOffsets({ groupId: "rakshak-synthetic-review-v1", topics: ["incidents"] });
      const committed = offsets[0]?.partitions.find(p => p.partition === 0);
      if (rows.rowCount && committed && BigInt(committed.offset) > BigInt(nextOffset)) {
        assert.equal(rows.rows[0].payload, JSON.stringify(next));
        assert.equal(rows.rows[0].status, "pending");
        resumed = true;
        break;
      }
      await delay(250);
    }
    assert.ok(resumed, "Restarted consumer did not resume");

  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      const done = await Promise.race([stopped.then(() => true), delay(3000).then(() => false)]);
      if (!done) { child.kill("SIGKILL"); await stopped; }
    }
    await producer.disconnect();
    await admin.disconnect();
    await pool.end();
  }
});

test("review consumer preserves a decided item on broker redelivery", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 100000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const { enqueueReview, decideReview } = require("./review-queue");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const kafka = new Kafka({ clientId: "review-redelivery-test", brokers: process.env.TEST_KAFKA_BROKERS.split(",") });
  const admin = kafka.admin();
  const producer = kafka.producer();
  const candidate = {
    schemaVersion: 1, isSimulated: true, id: "review-" + randomUUID(),
    deviceId: "demo-device", timestamp: "2026-01-01T00:00:00Z",
    kind: "impact", stage: "incident_candidate", status: "manual_review"
  };
  let child;
  let stopped;
  let output = "";
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, "002_review_queue.sql"), "utf8"));
    await admin.connect();
    await admin.createTopics({ waitForLeaders: true, topics: [{ topic: "incidents", numPartitions: 1, replicationFactor: 1 }] });
    await producer.connect();
    const payload = JSON.stringify(candidate);
    const sent = await producer.send({ topic: "incidents", messages: [{ key: candidate.id, value: payload }] });
    const offset = sent[0].baseOffset;
    const item = await enqueueReview(pool, {
      topic: "incidents", partition: 0, offset, payload, classification: "manual_review"
    });
    await decideReview(pool, { id: String(item.id), reviewer: "test-reviewer", decision: "approved", reason: "Synthetic review" });
    child = spawn(process.execPath, [path.join(__dirname, "review-consumer.js")], {
      env: { ...process.env, SYNTHETIC_DATABASE_URL: process.env.TEST_DATABASE_URL, KAFKA_BROKERS: process.env.TEST_KAFKA_BROKERS },
      stdio: ["ignore", "pipe", "pipe"]
    });
    child.stdout.on("data", data => { output += data; });
    child.stderr.on("data", data => { output += data; });
    stopped = new Promise((resolve, reject) => { child.once("exit", resolve); child.once("error", reject); });
    const deadline = Date.now() + 65000;
    let acknowledged = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error("Consumer exited: " + output);
      const offsets = await admin.fetchOffsets({ groupId: "rakshak-synthetic-review-v1", topics: ["incidents"] });
      const committed = offsets[0]?.partitions.find(p => p.partition === 0);
      if (committed && BigInt(committed.offset) > BigInt(offset)) {
        acknowledged = true;
        break;
      }
      await delay(250);
    }
    assert.ok(acknowledged, "Redelivered candidate was not acknowledged");
    const rows = await pool.query(
      "SELECT id,payload,status FROM synthetic_review_items WHERE source_topic=$1 AND source_partition=0 AND source_offset=$2",
      ["incidents", offset]
    );
    assert.equal(rows.rowCount, 1);
    assert.equal(String(rows.rows[0].id), String(item.id));
    assert.equal(rows.rows[0].payload, payload);
    assert.equal(rows.rows[0].status, "approved");
    const decisions = await pool.query("SELECT decision,reviewer,reason FROM synthetic_review_decisions WHERE item_id=$1", [item.id]);
    assert.equal(decisions.rowCount, 1);
    assert.equal(decisions.rows[0].decision, "approved");
    assert.equal(decisions.rows[0].reviewer, "test-reviewer");
    assert.equal(decisions.rows[0].reason, "Synthetic review");
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      const done = await Promise.race([stopped.then(() => true), delay(3000).then(() => false)]);
      if (!done) { child.kill("SIGKILL"); await stopped; }
    }
    await producer.disconnect();
    await admin.disconnect();
    await pool.end();
  }
});

test("concurrent manual decisions keep exactly one result", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const { Pool } = require("pg");
  const { enqueueReview, decideReview } = require("./review-queue");
  const { getReview } = require("./review-reader");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, "002_review_queue.sql"), "utf8"));
    const item = await enqueueReview(pool, {
      topic: "concurrent-review-" + randomUUID(),
      partition: 0,
      offset: "0",
      payload: "{}",
      classification: "manual_review"
    });
    const id = String(item.id);
    const inputs = [
      { id, reviewer: "reviewer-a", decision: "approved", reason: "Synthetic approval" },
      { id, reviewer: "reviewer-b", decision: "rejected", reason: "Synthetic rejection" }
    ];
    const results = await Promise.allSettled(inputs.map(input => decideReview(pool, input)));
    const winner = results.findIndex(result => result.status === "fulfilled");
    assert.notEqual(winner, -1);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    assert.equal(results[1 - winner].reason.message, "Review already decided");
    const review = await getReview(pool, id);
    assert.equal(review.status, inputs[winner].decision);
    assert.equal(review.decision, inputs[winner].decision);
    assert.equal(review.reviewer, inputs[winner].reviewer);
    assert.equal(review.reason, inputs[winner].reason);
    const count = await pool.query("SELECT count(*) FROM synthetic_review_decisions WHERE item_id=$1", [id]);
    assert.equal(count.rows[0].count, "1");
  } finally {
    await pool.end();
  }
});
