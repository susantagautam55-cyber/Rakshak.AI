"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerNotification } = require("./notification-postgres");
const { publishNext } = require("./notification-event-publisher");
const { consumeNotificationEvent } = require("./notification-event-consumer");

test("healthcare notification events publish through a recoverable Kafka outbox", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 120000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const kafka = new Kafka({
    clientId: "synthetic-healthcare-event-test",
    brokers: process.env.TEST_KAFKA_BROKERS.split(",")
  });
  const admin = kafka.admin();
  const producer = kafka.producer();
  const consumer = kafka.consumer({ groupId: "synthetic-healthcare-" + randomUUID() });
  const messageId = "healthcare-event-" + randomUUID();
  const message = createMessage({
    id: messageId,
    type: "blood.request",
    recipientId: "synthetic-coordinator",
    createdAt: "2026-12-24T00:00:00.000Z"
  });
  const plan = planNotification(message, "push", { push: true });
  let consumerConnected = false;
  let producerConnected = false;
  let adminConnected = false;
  let messageTimer;
  let registeredEventId;
  let racePlan;
  let concurrentEventId;

  try {
    await pool.query(fs.readFileSync(path.join(__dirname, "001_notification_outbox.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "002_notification_events_outbox.sql"), "utf8"));
    await pool.query(fs.readFileSync(path.join(__dirname, "003_notification_event_inbox.sql"), "utf8"));
    await pool.query("DELETE FROM healthcare.notification_events_outbox WHERE idempotency_key = $1", [plan.idempotencyKey]);
    await pool.query("DELETE FROM healthcare.notification_receipts WHERE idempotency_key = $1", [plan.idempotencyKey]);
    await pool.query("DELETE FROM healthcare.notification_outbox WHERE idempotency_key = $1", [plan.idempotencyKey]);

    const registered = await registerNotification(pool, plan);
    assert.equal(registered.duplicate, false);
    assert.equal(typeof registered.eventId, "string");
    registeredEventId = registered.eventId;
    assert.deepEqual(await registerNotification(pool, plan), { duplicate: true });

    const stored = await pool.query(
      "SELECT event_id, event_type, topic, payload, is_simulated FROM healthcare.notification_events_outbox WHERE idempotency_key = $1",
      [plan.idempotencyKey]
    );
    assert.equal(stored.rowCount, 1);
    assert.equal(stored.rows[0].event_id, registered.eventId);
    assert.equal(stored.rows[0].event_type, "healthcare.notification.queued");
    assert.equal(stored.rows[0].topic, "healthcare.notifications");
    assert.equal(stored.rows[0].is_simulated, true);
    assert.deepEqual(Object.keys(stored.rows[0].payload).sort(), [
      "data", "eventId", "eventType", "isSimulated", "occurredAt", "schemaVersion"
    ]);
    assert.deepEqual(Object.keys(stored.rows[0].payload.data).sort(), [
      "channel", "messageId", "priority", "recipientId", "template"
    ]);

    await admin.connect();
    adminConnected = true;
    await admin.createTopics({
      waitForLeaders: true,
      topics: [{ topic: "healthcare.notifications", numPartitions: 1, replicationFactor: 1 }]
    });
    await producer.connect();
    producerConnected = true;
    await consumer.connect();
    consumerConnected = true;
    await consumer.subscribe({ topic: "healthcare.notifications", fromBeginning: true });

    let resolveMessages;
    let rejectMessages;
    const received = new Promise((resolve, reject) => {
      resolveMessages = resolve;
      rejectMessages = reject;
    });
    const matchingMessages = [];
    messageTimer = setTimeout(() => rejectMessages(new Error("Timed out waiting for Kafka redelivery")), 45000);
    consumer.run({
      autoCommit: false,
      eachMessage: async ({ topic, partition, message: kafkaMessage }) => {
        if (kafkaMessage.key?.toString() !== registered.eventId) return;
        const result = await consumeNotificationEvent({
          pool,
          topic,
          partition,
          message: kafkaMessage,
          commitOffsets: offsets => consumer.commitOffsets(offsets)
        });
        matchingMessages.push({ result, payload: JSON.parse(kafkaMessage.value.toString("utf8")) });
        if (matchingMessages.length === 2) resolveMessages(matchingMessages);
      }
    }).catch(rejectMessages);

    const acknowledgementLost = {
      send: async request => {
        await producer.send(request);
        throw new Error("Simulated Kafka acknowledgement loss");
      }
    };
    await assert.rejects(
      publishNext(pool, acknowledgementLost, "healthcare-worker-a", 30000),
      /acknowledgement loss/
    );
    const pending = await pool.query(
      "SELECT published_at, lease_owner, lease_token, publish_attempts FROM healthcare.notification_events_outbox WHERE event_id = $1",
      [registered.eventId]
    );
    assert.equal(pending.rows[0].published_at, null);
    assert.equal(pending.rows[0].lease_owner, "healthcare-worker-a");
    assert.equal(typeof pending.rows[0].lease_token, "string");
    assert.equal(Number(pending.rows[0].publish_attempts), 1);

    await pool.query(
      "UPDATE healthcare.notification_events_outbox SET lease_expires_at = now() - interval '1 second' WHERE event_id = $1",
      [registered.eventId]
    );
    const published = await publishNext(pool, producer, "healthcare-worker-b", 30000);
    assert.deepEqual(published, {
      eventId: registered.eventId,
      eventType: "healthcare.notification.queued",
      topic: "healthcare.notifications",
      publishAttempt: 2
    });

    const messages = await received;
    clearTimeout(messageTimer);
    messageTimer = null;
    assert.equal(messages.length, 2);
    assert.equal(messages[0].result.duplicate, false);
    assert.equal(messages[1].result.duplicate, true);
    assert.deepEqual(messages[0].payload, messages[1].payload);
    assert.equal(messages[0].payload.isSimulated, true);
    assert.equal(messages[0].payload.eventId, registered.eventId);

    const inbox = await pool.query("SELECT count(*) AS n FROM healthcare.notification_event_inbox WHERE event_id = $1", [registered.eventId]);
    assert.equal(Number(inbox.rows[0].n), 1);

    const replayMessage = { key: Buffer.from(registered.eventId), value: Buffer.from(JSON.stringify(messages[0].payload)), offset: "25" };
    await assert.rejects(consumeNotificationEvent({
      pool, topic: "healthcare.notifications", partition: 0, message: replayMessage,
      commitOffsets: async () => { throw new Error("Simulated offset commit failure"); }
    }), /offset commit failure/);
    const retriedOffsets = [];
    const replay = await consumeNotificationEvent({
      pool, topic: "healthcare.notifications", partition: 0, message: replayMessage,
      commitOffsets: async offsets => retriedOffsets.push(offsets)
    });
    assert.deepEqual(replay, { duplicate: true, eventId: registered.eventId });
    assert.deepEqual(retriedOffsets, [[{ topic: "healthcare.notifications", partition: 0, offset: "26" }]]);

    const conflictingPayload = { ...messages[0].payload, occurredAt: "2026-12-25T00:00:00.000Z" };
    let conflictAcknowledged = false;
    await assert.rejects(consumeNotificationEvent({
      pool, topic: "healthcare.notifications", partition: 0,
      message: { key: Buffer.from(registered.eventId), value: Buffer.from(JSON.stringify(conflictingPayload)), offset: "26" },
      commitOffsets: async () => { conflictAcknowledged = true; }
    }), /conflicting healthcare event ID/i);
    assert.equal(conflictAcknowledged, false);

    const unexpectedPayload = { ...messages[0].payload, data: { ...messages[0].payload.data, patientNotes: "must not be accepted" } };
    await assert.rejects(consumeNotificationEvent({
      pool, topic: "healthcare.notifications", partition: 0,
      message: { key: Buffer.from(registered.eventId), value: Buffer.from(JSON.stringify(unexpectedPayload)), offset: "27" },
      commitOffsets: async () => { throw new Error("Invalid event was acknowledged"); }
    }), /unexpected healthcare event fields/i);

    concurrentEventId = createHash("sha256").update("synthetic-concurrent-healthcare-event").digest("hex");
    const concurrentPayload = {
      schemaVersion: 1,
      eventId: concurrentEventId,
      eventType: "healthcare.notification.queued",
      occurredAt: "2026-12-24T00:00:00.000Z",
      isSimulated: true,
      data: {
        messageId: "synthetic-concurrent-message",
        recipientId: "synthetic-coordinator",
        channel: "push",
        priority: "urgent",
        template: "blood.request"
      }
    };
    const concurrentOffsets = [];
    const concurrentResults = await Promise.all(["50", "51"].map(offset =>
      consumeNotificationEvent({
        pool,
        topic: "healthcare.notifications",
        partition: 1,
        message: {
          key: Buffer.from(concurrentEventId),
          value: Buffer.from(JSON.stringify(concurrentPayload)),
          offset
        },
        commitOffsets: async offsets => concurrentOffsets.push(offsets)
      })
    ));
    assert.deepEqual(concurrentResults.map(result => result.duplicate).sort(), [false, true]);
    assert.equal(concurrentOffsets.length, 2);
    const concurrentInbox = await pool.query(
      "SELECT count(*) AS n FROM healthcare.notification_event_inbox WHERE event_id = $1",
      [concurrentEventId]
    );
    assert.equal(Number(concurrentInbox.rows[0].n), 1);

    const completed = await pool.query(`SELECT published_at, lease_owner, lease_token, lease_expires_at FROM healthcare.notification_events_outbox WHERE event_id = $1`,
      "SELECT published_at, lease_owner, lease_token, lease_expires_at FROM healthcare.notification_events_outbox WHERE event_id = $1",
      [registered.eventId]
    );
    assert.ok(completed.rows[0].published_at);
    assert.equal(completed.rows[0].lease_owner, null);
    assert.equal(completed.rows[0].lease_token, null);
    assert.equal(completed.rows[0].lease_expires_at, null);
    racePlan = planNotification(createMessage({
      id: "healthcare-lease-race-" + randomUUID(),
      type: "blood.request",
      recipientId: "synthetic-coordinator",
      createdAt: "2026-12-24T00:00:00.000Z"
    }), "push", { push: true });
    await registerNotification(pool, racePlan);
    let startStaleSend;
    let finishStaleSend;
    const staleSendStarted = new Promise(resolve => { startStaleSend = resolve; });
    const staleSendGate = new Promise(resolve => { finishStaleSend = resolve; });
    const stalePublisher = publishNext(pool, {
      send: async () => {
        startStaleSend();
        await staleSendGate;
      }
    }, "same-worker-id", 30000);
    await staleSendStarted;
    const staleLease = await pool.query(
      "SELECT event_id, lease_token FROM healthcare.notification_events_outbox WHERE idempotency_key = $1",
      [racePlan.idempotencyKey]
    );
    await pool.query(
      "UPDATE healthcare.notification_events_outbox SET lease_expires_at = now() - interval '1 second' WHERE idempotency_key = $1",
      [racePlan.idempotencyKey]
    );
    assert.equal(typeof staleLease.rows[0].lease_token, "string");
    const replacement = await publishNext(pool, producer, "same-worker-id", 30000);
    assert.deepEqual(replacement, {
      eventId: staleLease.rows[0].event_id,
      eventType: "healthcare.notification.queued",
      topic: "healthcare.notifications",
      publishAttempt: 2
    });
    finishStaleSend();
    await assert.rejects(stalePublisher, /event lease lost/i);
    const replacementState = await pool.query(
      "SELECT published_at, lease_owner, lease_token, publish_attempts FROM healthcare.notification_events_outbox WHERE idempotency_key = $1",
      [racePlan.idempotencyKey]
    );
    assert.ok(replacementState.rows[0].published_at);
    assert.equal(replacementState.rows[0].lease_owner, null);
    assert.equal(replacementState.rows[0].lease_token, null);
    assert.equal(Number(replacementState.rows[0].publish_attempts), 2);
  } finally {
    if (messageTimer) clearTimeout(messageTimer);
    if (consumerConnected) await consumer.disconnect();
    if (producerConnected) await producer.disconnect();
    if (adminConnected) await admin.disconnect();
    if (registeredEventId) await pool.query("DELETE FROM healthcare.notification_event_inbox WHERE event_id = $1", [registeredEventId]).catch(() => {});
    if (concurrentEventId) await pool.query("DELETE FROM healthcare.notification_event_inbox WHERE event_id = $1", [concurrentEventId]).catch(() => {});
    await pool.query("DELETE FROM healthcare.notification_events_outbox WHERE idempotency_key = $1", [plan.idempotencyKey]).catch(() => {});
    await pool.query("DELETE FROM healthcare.notification_receipts WHERE idempotency_key = $1", [plan.idempotencyKey]).catch(() => {});
    await pool.query("DELETE FROM healthcare.notification_outbox WHERE idempotency_key = $1", [plan.idempotencyKey]).catch(() => {});
    if (racePlan) {
      await pool.query("DELETE FROM healthcare.notification_events_outbox WHERE idempotency_key = $1", [racePlan.idempotencyKey]).catch(() => {});
      await pool.query("DELETE FROM healthcare.notification_outbox WHERE idempotency_key = $1", [racePlan.idempotencyKey]).catch(() => {});
    }
    await pool.end();
  }
});
