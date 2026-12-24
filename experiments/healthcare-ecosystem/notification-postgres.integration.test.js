"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const {
  registerNotification,
  recordNotificationReceipt,
  retryNotificationInStore,
  cancelNotificationInStore,
  claimPendingNotifications,
  getNotificationHistory,
  getNotificationOutboxSummary
} = require("./notification-postgres");

test("PostgreSQL notification outbox persists history, retries and recoverable leases", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const ids = [];
  const makePlan = (type = "blood.request") => {
    const id = "healthcare-outbox-" + randomUUID();
    const message = createMessage({
      id,
      type,
      recipientId: "synthetic-staff",
      createdAt: "2026-12-24T00:00:00.000Z"
    });
    const plan = planNotification(message, "push", { push: true });
    ids.push(plan.idempotencyKey);
    return plan;
  };
  const at = milliseconds => new Date(Date.parse("2026-12-24T00:00:00.000Z") + milliseconds).toISOString();

  try {
    const migration = fs.readFileSync(path.join(__dirname, "001_notification_outbox.sql"), "utf8");
    await pool.query(migration);
    const eventMigration = fs.readFileSync(path.join(__dirname, "002_notification_events_outbox.sql"), "utf8");
    await pool.query(eventMigration);

    const deliveredPlan = makePlan();
    const registration = await registerNotification(pool, deliveredPlan);
    assert.equal(registration.duplicate, false);
    assert.equal(typeof registration.eventId, "string");
    assert.deepEqual(await registerNotification(pool, deliveredPlan), { duplicate: true });
    const eventCount = await pool.query(
      "SELECT count(*) AS n FROM healthcare.notification_events_outbox WHERE idempotency_key = $1",
      [deliveredPlan.idempotencyKey]
    );
    assert.equal(Number(eventCount.rows[0].n), 1);

    const conflictingPlan = planNotification(createMessage({
      id: deliveredPlan.messageId,
      type: "appointment.update",
      recipientId: deliveredPlan.recipientId,
      createdAt: "2026-12-24T00:00:00.000Z"
    }), "push", { push: true });
    assert.equal(conflictingPlan.idempotencyKey, deliveredPlan.idempotencyKey);
    await assert.rejects(registerNotification(pool, conflictingPlan), /conflicting notification key/i);

    const rollbackPlan = makePlan();
    await pool.query("CREATE OR REPLACE FUNCTION healthcare.reject_notification_event_insert() RETURNS trigger LANGUAGE plpgsql AS $ BEGIN RAISE EXCEPTION 'synthetic event outbox failure'; END; $");
    await pool.query("CREATE TRIGGER reject_notification_event_insert BEFORE INSERT ON healthcare.notification_events_outbox FOR EACH ROW EXECUTE FUNCTION healthcare.reject_notification_event_insert()");
    await assert.rejects(registerNotification(pool, rollbackPlan), /synthetic event outbox failure/);
    const rolledBack = await pool.query("SELECT count(*) AS n FROM healthcare.notification_outbox WHERE idempotency_key = $1", [rollbackPlan.idempotencyKey]);
    assert.equal(Number(rolledBack.rows[0].n), 0);
    await pool.query("DROP TRIGGER reject_notification_event_insert ON healthcare.notification_events_outbox");
    await pool.query("DROP FUNCTION healthcare.reject_notification_event_insert()");

    const sent = { id: "receipt-sent-" + randomUUID(), state: "sent", at: at(1000), attempt: 1 };
    const delivered = { id: "receipt-delivered-" + randomUUID(), state: "delivered", at: at(2000), attempt: 1 };
    assert.deepEqual(await recordNotificationReceipt(pool, deliveredPlan.idempotencyKey, sent), { duplicate: false });
    assert.deepEqual(await recordNotificationReceipt(pool, deliveredPlan.idempotencyKey, sent), { duplicate: true });
    assert.deepEqual(await recordNotificationReceipt(pool, deliveredPlan.idempotencyKey, delivered), { duplicate: false });
    const deliveredHistory = await getNotificationHistory(pool, deliveredPlan.idempotencyKey);
    assert.equal(deliveredHistory.deliveryState, "delivered");
    assert.equal(deliveredHistory.receipts.length, 2);
    await assert.rejects(retryNotificationInStore(pool, deliveredPlan.idempotencyKey), /failed messages/i);

    const retryPlan = makePlan();
    await registerNotification(pool, retryPlan);
    await recordNotificationReceipt(pool, retryPlan.idempotencyKey, {
      id: "receipt-failed-" + randomUUID(), state: "failed", at: at(3000), attempt: 1
    });
    assert.deepEqual(await retryNotificationInStore(pool, retryPlan.idempotencyKey), {
      attempt: 2,
      deliveryState: "queued"
    });
    await assert.rejects(recordNotificationReceipt(pool, retryPlan.idempotencyKey, {
      id: "receipt-stale-" + randomUUID(), state: "sent", at: at(4000), attempt: 1
    }), /stale or unknown attempt/i);
    await recordNotificationReceipt(pool, retryPlan.idempotencyKey, {
      id: "receipt-failed-second-" + randomUUID(), state: "failed", at: at(5000), attempt: 2
    });
    assert.deepEqual(await retryNotificationInStore(pool, retryPlan.idempotencyKey), {
      attempt: 3,
      deliveryState: "queued"
    });
    await recordNotificationReceipt(pool, retryPlan.idempotencyKey, {
      id: "receipt-failed-third-" + randomUUID(), state: "failed", at: at(6000), attempt: 3
    });
    await assert.rejects(retryNotificationInStore(pool, retryPlan.idempotencyKey), /retry limit reached/i);

    const leasedPlan = makePlan();
    await registerNotification(pool, leasedPlan);
    const [firstClaim, competingClaim] = await Promise.all([
      claimPendingNotifications(pool, "worker-a", 10, 30000),
      claimPendingNotifications(pool, "worker-b", 10, 30000)
    ]);
    const claims = [...firstClaim, ...competingClaim].filter(item => item.idempotencyKey === leasedPlan.idempotencyKey);
    assert.equal(claims.length, 1);
    assert.equal(claims[0].isSimulated, true);
    assert.equal(claims[0].attempt, 1);

    await pool.query(
      "UPDATE healthcare.notification_outbox SET lease_expires_at = now() - interval '1 second' WHERE idempotency_key = $1",
      [leasedPlan.idempotencyKey]
    );
    const recovered = await claimPendingNotifications(pool, "worker-after-restart", 10, 30000);
    assert.equal(recovered.filter(item => item.idempotencyKey === leasedPlan.idempotencyKey).length, 1);

    await recordNotificationReceipt(pool, leasedPlan.idempotencyKey, {
      id: "receipt-recovered-" + randomUUID(), state: "sent", at: at(7000), attempt: 1
    });
    const afterReceipt = await getNotificationHistory(pool, leasedPlan.idempotencyKey);
    assert.equal(afterReceipt.deliveryState, "sent");

    const cancelledPlan = makePlan();
    await registerNotification(pool, cancelledPlan);
    assert.deepEqual(await cancelNotificationInStore(pool, cancelledPlan.idempotencyKey), {
      deliveryState: "cancelled"
    });
    const cancelledClaims = await claimPendingNotifications(pool, "worker-cancel-check", 100, 30000);
    assert.equal(cancelledClaims.some(item => item.idempotencyKey === cancelledPlan.idempotencyKey), false);
    await assert.rejects(retryNotificationInStore(pool, cancelledPlan.idempotencyKey));

    await assert.rejects(claimPendingNotifications(pool, "", 10, 30000), /worker id required/i);
    await assert.rejects(claimPendingNotifications(pool, "worker", 101, 30000), /claim limit/i);
    await assert.rejects(claimPendingNotifications(pool, "worker", 10, 999), /lease/i);

    assert.deepEqual(await getNotificationOutboxSummary(pool), {
      queued: 0,
      sent: 1,
      delivered: 1,
      failed: 1,
      cancelled: 1,
      claimable: 0,
      oldestQueuedAt: null
    });
  } finally {
    await pool.query("DROP TRIGGER IF EXISTS reject_notification_event_insert ON healthcare.notification_events_outbox").catch(() => {});
    await pool.query("DROP FUNCTION IF EXISTS healthcare.reject_notification_event_insert()").catch(() => {});
    if (ids.length) {
      await pool.query("DELETE FROM healthcare.notification_events_outbox WHERE idempotency_key = ANY($1::text[])", [ids]);
      await pool.query("DELETE FROM healthcare.notification_receipts WHERE idempotency_key = ANY($1::text[])", [ids]);
      await pool.query("DELETE FROM healthcare.notification_outbox WHERE idempotency_key = ANY($1::text[])", [ids]);
    }
    await pool.end();
  }
});
