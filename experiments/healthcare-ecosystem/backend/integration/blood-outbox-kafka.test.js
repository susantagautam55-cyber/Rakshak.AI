import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { applyMigrations } from "../src/storage/migrations.js";
import { submitRequest } from "../src/blood/requests.js";
import { createLocalKafka, startLocalBloodWorker } from "../src/events/local-kafka.js";
import { consumeBloodEvent } from "../src/notifications/consume-blood-event.js";

const adminUrl = process.env.RAKSHAK_TEST_POSTGRES_URL;
const broker = process.env.RAKSHAK_TEST_KAFKA_BROKER;
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

async function waitFor(check) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("NOTIFICATION_TIMEOUT");
}

test("PostgreSQL outbox reaches Kafka and replay keeps one notification", {
  skip: !adminUrl || !broker,
  timeout: 60000
}, async () => {
  const suffix = randomUUID().replaceAll("-", "");
  const database = "rakshak_test_" + suffix;
  const topic = "test.healthcare.blood." + suffix;
  const admin = new pg.Client({ connectionString: adminUrl });
  const kafkaAdmin = createLocalKafka([broker]).admin();
  let pool;
  let worker;
  let databaseCreated = false;
  let kafkaConnected = false;
  let topicCreated = false;
  let received;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${database}"`);
    databaseCreated = true;
    const url = new URL(adminUrl);
    url.pathname = "/" + database;
    pool = new pg.Pool({ connectionString: url.toString() });
    await applyMigrations(pool);
    await pool.query(await readFile(new URL("../fixtures/001_fictional.sql", import.meta.url), "utf8"));
    const submitted = await submitRequest(pool, id(1), {
      submissionKey: "kafka-integration",
      hospitalFacilityId: id(201),
      receivingOrganisationId: id(102)
    });
    assert.equal(submitted.created, true);
    await kafkaAdmin.connect();
    kafkaConnected = true;
    await kafkaAdmin.createTopics({ topics: [{ topic, numPartitions: 1, replicationFactor: 1 }] });
    topicCreated = true;
    worker = await startLocalBloodWorker({
      brokers: [broker],
      pool,
      topic,
      groupId: "test-" + suffix,
      resolveRecipients: async event => {
        received = event;
        return [id(2)];
      }
    });
    assert.equal(await worker.publishBatch(), 1);
    await waitFor(async () => {
      const result = await pool.query(
        "SELECT id FROM integration.notification_attempt WHERE request_id = $1",
        [submitted.request.id]
      );
      return result.rows.length === 1;
    });
    assert.equal(received.aggregateId, submitted.request.id);
    const replay = await consumeBloodEvent(pool, received, async () => [id(2)]);
    assert.deepEqual(replay, { created: 0, existing: 1 });
    const attempts = await pool.query(
      "SELECT count(*)::int AS count FROM integration.notification_attempt WHERE request_id = $1",
      [submitted.request.id]
    );
    assert.equal(attempts.rows[0].count, 1);
    assert.equal(await worker.publishBatch(), 0);
    const outbox = await pool.query(
      "SELECT published_at FROM outbox.event WHERE aggregate_id = $1",
      [submitted.request.id]
    );
    assert.ok(outbox.rows[0].published_at);
  } finally {
    try {
      if (worker) await worker.stop();
    } finally {
      try {
        if (topicCreated) await kafkaAdmin.deleteTopics({ topics: [topic] });
      } finally {
        try {
          if (kafkaConnected) await kafkaAdmin.disconnect();
        } finally {
          if (pool) await pool.end();
          try {
            if (databaseCreated) await admin.query(`DROP DATABASE "${database}"`);
          } finally {
            await admin.end();
          }
        }
      }
    }
  }
});
