"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerNotification, getNotificationHistory } = require("./notification-postgres");
const { applyLifecycle } = require("./notification-lifecycle-store");

test("lifecycle changes and journal entries commit together", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const message = createMessage({
    id: "lifecycle-" + randomUUID(), type: "blood.request",
    recipientId: "synthetic-staff", createdAt: "2026-12-24T00:00:00.000Z"
  });
  const plan = planNotification(message, "push", { push: true });
  const key = plan.idempotencyKey;
  const at = "2026-12-24T00:00:01.000Z";
  try {
    for (const file of ["001_notification_outbox.sql", "002_notification_events_outbox.sql", "004_notification_lifecycle_journal.sql", "005_notification_lifecycle_publish.sql"]) {
      await pool.query(fs.readFileSync(path.join(__dirname, file), "utf8"));
    }
    await registerNotification(pool, plan);
    const receipt = { id: "failed-" + randomUUID(), state: "failed", attempt: 1, at };
    const first = await applyLifecycle(pool, key, "receipt", receipt);
    assert.equal(first.record.deliveryState, "failed");
    assert.equal((await applyLifecycle(pool, key, "receipt", receipt)).duplicate, true);
    const retry = await applyLifecycle(pool, key, "retry", { expectedAttempt: 1, at });
    assert.equal(retry.record.attempts, 2);
    await assert.rejects(applyLifecycle(pool, key, "retry", { expectedAttempt: 1, at }), /stale/i);
    const cancelled = await applyLifecycle(pool, key, "cancel", { at });
    assert.equal(cancelled.record.deliveryState, "cancelled");
    assert.equal((await applyLifecycle(pool, key, "cancel", { at })).duplicate, true);
    const journal = await pool.query("SELECT event_type FROM healthcare.notification_lifecycle_journal WHERE idempotency_key = $1", [key]);
    assert.deepEqual(journal.rows.map(r => r.event_type).sort(), [
      "healthcare.notification.cancelled", "healthcare.notification.failed", "healthcare.notification.retried"
    ]);
    assert.equal((await getNotificationHistory(pool, key)).deliveryState, "cancelled");
    const { publishLifecycleNext } = require("./notification-lifecycle-publisher");
    const sent = [];
    const producer = { async send(message) { sent.push(message); } };
    for (let i = 0; i < 3; i++) assert.ok(await publishLifecycleNext(pool, producer));
    assert.equal(sent.length, 3);
    assert.ok(sent.every(message => message.topic === "healthcare.notification.lifecycle"));
    const published = await pool.query(
      "SELECT count(*) AS n FROM healthcare.notification_lifecycle_journal WHERE idempotency_key = $1 AND published_at IS NOT NULL", [key]
    );
    assert.equal(Number(published.rows[0].n), 3);
  } finally {
    await pool.query("DELETE FROM healthcare.notification_lifecycle_journal WHERE idempotency_key = $1", [key]).catch(() => {});
    await pool.query("DELETE FROM healthcare.notification_events_outbox WHERE idempotency_key = $1", [key]);
    await pool.query("DELETE FROM healthcare.notification_receipts WHERE idempotency_key = $1", [key]);
    await pool.query("DELETE FROM healthcare.notification_outbox WHERE idempotency_key = $1", [key]);
    await pool.end();
  }
});
