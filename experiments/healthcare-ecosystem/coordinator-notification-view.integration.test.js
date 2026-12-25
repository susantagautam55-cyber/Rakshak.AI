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
const { getCoordinatorNotificationView } = require("./coordinator-notification-view");

test("coordinator view shows bounded synthetic lifecycle history", {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 30000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const plan = planNotification(createMessage({
    id: "coordinator-view-" + randomUUID(), type: "blood.request",
    recipientId: "synthetic-staff", createdAt: "2026-12-24T00:00:00.000Z"
  }), "push", { push: true });
  const key = plan.idempotencyKey;
  const at = "2026-12-24T00:00:01.000Z";
  try {
    for (const file of ["001_notification_outbox.sql", "002_notification_events_outbox.sql", "004_notification_lifecycle_journal.sql"]) {
      await pool.query(fs.readFileSync(path.join(__dirname, file), "utf8"));
    }
    assert.equal(await getCoordinatorNotificationView(pool, key), null);
    await registerNotification(pool, plan);
    const initial = await getCoordinatorNotificationView(pool, key);
    assert.equal(initial.isSimulated, true);
    assert.equal(initial.deliveryState, "queued");
    assert.deepEqual(initial.history, []);
    assert.equal(initial.omittedHistory, 0);

    await applyLifecycle(pool, key, "receipt", { id: "synthetic-failed", state: "failed", attempt: 1, at });
    await applyLifecycle(pool, key, "retry", { expectedAttempt: 1, at });
    await applyLifecycle(pool, key, "cancel", { at });
    const full = await getCoordinatorNotificationView(pool, key);
    assert.equal(full.deliveryState, "cancelled");
    assert.equal(full.attempt, 2);
    assert.equal(full.history.length, 3);
    assert.equal(full.omittedHistory, 0);
    assert.deepEqual(full.history.map(h => h.eventType).sort(), [
      "healthcare.notification.cancelled", "healthcare.notification.failed", "healthcare.notification.retried"
    ]);
    const limited = await getCoordinatorNotificationView(pool, key, 1);
    assert.equal(limited.history.length, 1);
    assert.equal(limited.omittedHistory, 2);
    await assert.rejects(getCoordinatorNotificationView(pool, key, 0), /history limit/i);
    await assert.rejects(getCoordinatorNotificationView(pool, "", 1), /key required/i);
  } finally {
    for (const table of ["notification_lifecycle_journal", "notification_events_outbox", "notification_receipts", "notification_outbox"]) {
      await pool.query("DELETE FROM healthcare." + table + " WHERE idempotency_key = $1", [key]).catch(() => {});
    }
    await pool.end();
  }
});
