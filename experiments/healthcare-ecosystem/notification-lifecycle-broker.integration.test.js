"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerNotification } = require("./notification-postgres");
const { applyLifecycle } = require("./notification-lifecycle-store");
const { publishLifecycleNext } = require("./notification-lifecycle-publisher");
const { consumeLifecycle } = require("./notification-lifecycle-consumer");

test("lifecycle publication recovers from lost acknowledgement through Kafka", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 120000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const kafka = new Kafka({
    clientId: "synthetic-lifecycle-test",
    brokers: process.env.TEST_KAFKA_BROKERS.split(",")
  });
  const admin = kafka.admin();
  const producer = kafka.producer();
  const consumer = kafka.consumer({ groupId: "synthetic-lifecycle-" + randomUUID() });
  const plan = planNotification(createMessage({
    id: "lifecycle-broker-" + randomUUID(),
    type: "blood.request", recipientId: "synthetic-staff",
    createdAt: "2026-12-24T00:00:00.000Z"
  }), "push", { push: true });
  const key = plan.idempotencyKey;
  let eventId, timer, adminConnected = false, producerConnected = false, consumerConnected = false;
  try {
    for (const file of [
      "001_notification_outbox.sql", "002_notification_events_outbox.sql",
      "004_notification_lifecycle_journal.sql", "005_notification_lifecycle_publish.sql",
      "006_notification_lifecycle_inbox.sql"
    ]) await pool.query(fs.readFileSync(path.join(__dirname, file), "utf8"));

    await registerNotification(pool, plan);
    const result = await applyLifecycle(pool, key, "receipt", {
      id: "synthetic-receipt-" + randomUUID(), state: "failed", attempt: 1,
      at: "2026-12-24T00:00:01.000Z"
    });
    eventId = result.event.eventId;
    await admin.connect();
    adminConnected = true;
    await admin.createTopics({
      waitForLeaders: true,
      topics: [{ topic: "healthcare.notification.lifecycle", numPartitions: 1, replicationFactor: 1 }]
    });
    await producer.connect();
    producerConnected = true;
    await consumer.connect();
    consumerConnected = true;
    await consumer.subscribe({ topic: "healthcare.notification.lifecycle", fromBeginning: true });

    const messages = [];
    let resolveReceived, rejectReceived;
    const received = new Promise((resolve, reject) => {
      resolveReceived = resolve;
      rejectReceived = reject;
    });
    received.catch(() => {});
    timer = setTimeout(() => rejectReceived(new Error("Timed out waiting for lifecycle messages")), 45000);
    consumer.run({
      autoCommit: false,
      eachMessage: async ({ topic, partition, message }) => {
        if (message.key?.toString() !== eventId) return;
        const result = await consumeLifecycle({
          pool, topic, partition, message,
          commitOffsets: offsets => consumer.commitOffsets(offsets)
        });
        messages.push({ result, payload: JSON.parse(message.value.toString("utf8")) });
        if (messages.length === 2) resolveReceived();
      }
    }).catch(rejectReceived);

    await assert.rejects(publishLifecycleNext(pool, {
      send: async request => {
        await producer.send(request);
        throw new Error("Simulated acknowledgement loss");
      }
    }), /acknowledgement loss/);
    const pending = await pool.query(
      "SELECT published_at, publish_attempts, lease_token FROM healthcare.notification_lifecycle_journal WHERE event_id = $1",
      [eventId]
    );
    assert.equal(pending.rows[0].published_at, null);
    assert.equal(Number(pending.rows[0].publish_attempts), 1);
    assert.equal(typeof pending.rows[0].lease_token, "string");
    await pool.query(
      "UPDATE healthcare.notification_lifecycle_journal SET lease_expires_at = now() - interval '1 second' WHERE event_id = $1",
      [eventId]
    );
    assert.deepEqual(await publishLifecycleNext(pool, producer), { eventId, publishAttempt: 2 });
    await received;
    assert.deepEqual(messages.map(m => m.result.duplicate), [false, true]);
    assert.deepEqual(messages[0].payload, messages[1].payload);
    assert.equal(messages[0].payload.isSimulated, true);
    const inbox = await pool.query(
      "SELECT count(*) AS n FROM healthcare.notification_lifecycle_inbox WHERE event_id = $1", [eventId]
    );
    assert.equal(Number(inbox.rows[0].n), 1);
    const published = await pool.query(
      "SELECT published_at, lease_token, lease_expires_at FROM healthcare.notification_lifecycle_journal WHERE event_id = $1",
      [eventId]
    );
    assert.ok(published.rows[0].published_at);
    assert.equal(published.rows[0].lease_token, null);
    assert.equal(published.rows[0].lease_expires_at, null);
  } finally {
    if (timer) clearTimeout(timer);
    if (consumerConnected) await consumer.disconnect();
    if (producerConnected) await producer.disconnect();
    if (adminConnected) await admin.disconnect();
    if (eventId) await pool.query("DELETE FROM healthcare.notification_lifecycle_inbox WHERE event_id = $1", [eventId]).catch(() => {});
    for (const table of ["notification_lifecycle_journal", "notification_events_outbox", "notification_receipts", "notification_outbox"]) {
      await pool.query("DELETE FROM healthcare." + table + " WHERE idempotency_key = $1", [key]).catch(() => {});
    }
    await pool.end();
  }
});
