"use strict";

const { createHash } = require("node:crypto");
const {
  registerPlan,
  applyReceipt,
  retryNotification,
  cancelNotification
} = require("./notification-tracking");

function toRecord(row, receipts = []) {
  return {
    plan: {
      messageId: row.message_id,
      recipientId: row.recipient_id,
      channel: row.channel,
      priority: row.priority,
      idempotencyKey: row.idempotency_key,
      template: row.template,
      isSimulated: row.is_simulated
    },
    deliveryState: row.delivery_state,
    attempts: row.attempt_count,
    receipts: receipts.map(receipt => ({
      id: receipt.receipt_id,
      state: receipt.delivery_state,
      at: new Date(receipt.occurred_at).toISOString(),
      attempt: receipt.attempt
    }))
  };
}

async function inTransaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {
      // Preserve the original transaction error.
    }
    throw error;
  } finally {
    client.release();
  }
}

async function lockNotification(client, key) {
  const result = await client.query(
    "SELECT * FROM healthcare.notification_outbox WHERE idempotency_key = $1 FOR UPDATE",
    [key]
  );
  if (!result.rowCount) throw new Error("Unknown notification");
  const receipts = await client.query(
    "SELECT receipt_id, delivery_state, attempt, occurred_at FROM healthcare.notification_receipts WHERE idempotency_key = $1 ORDER BY occurred_at, receipt_id",
    [key]
  );
  return toRecord(result.rows[0], receipts.rows);
}

async function registerNotification(pool, plan) {
  registerPlan([], plan);
  return inTransaction(pool, async client => {
    const inserted = await client.query(
      `INSERT INTO healthcare.notification_outbox
        (idempotency_key, message_id, recipient_id, channel, priority, template, is_simulated)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING idempotency_key`,
      [plan.idempotencyKey, plan.messageId, plan.recipientId, plan.channel, plan.priority, plan.template]
    );
    if (inserted.rowCount) {
      const eventId = createHash("sha256").update(plan.idempotencyKey).digest("hex");
      const payload = {
        schemaVersion: 1,
        eventId,
        eventType: "healthcare.notification.queued",
        occurredAt: new Date().toISOString(),
        isSimulated: true,
        data: {
          messageId: plan.messageId,
          recipientId: plan.recipientId,
          channel: plan.channel,
          priority: plan.priority,
          template: plan.template
        }
      };
      await client.query(
        `INSERT INTO healthcare.notification_events_outbox
          (event_id, idempotency_key, event_type, topic, payload, is_simulated)
         VALUES ($1, $2, $3, $4, $5::jsonb, true)`,
        [eventId, plan.idempotencyKey, payload.eventType, "healthcare.notifications", JSON.stringify(payload)]
      );
      return { duplicate: false, eventId };
    }

    const existing = await client.query(
      "SELECT * FROM healthcare.notification_outbox WHERE idempotency_key = $1 FOR UPDATE",
      [plan.idempotencyKey]
    );
    const row = existing.rows[0];
    const matches = row.message_id === plan.messageId &&
      row.recipient_id === plan.recipientId &&
      row.channel === plan.channel &&
      row.priority === plan.priority &&
      row.template === plan.template &&
      row.is_simulated === true;
    if (!matches) throw new Error("Conflicting notification key");
    return { duplicate: true };
  });
}

async function recordNotificationReceipt(pool, key, receipt) {
  return inTransaction(pool, async client => {
    const record = await lockNotification(client, key);
    const normalizedReceipt = { ...receipt, at: new Date(receipt.at).toISOString() };
    const result = applyReceipt([record], key, normalizedReceipt);
    if (result.duplicate) return { duplicate: true };

    await client.query(
      `INSERT INTO healthcare.notification_receipts
        (idempotency_key, receipt_id, delivery_state, attempt, occurred_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [key, receipt.id, receipt.state, receipt.attempt, receipt.at]
    );
    const updated = result.records[0];
    await client.query(
      `UPDATE healthcare.notification_outbox
       SET delivery_state = $2, updated_at = now(), lease_owner = NULL, lease_expires_at = NULL
       WHERE idempotency_key = $1`,
      [key, updated.deliveryState]
    );
    return { duplicate: false };
  });
}

async function retryNotificationInStore(pool, key) {
  return inTransaction(pool, async client => {
    const record = await lockNotification(client, key);
    const updated = retryNotification([record], key)[0];
    await client.query(
      `UPDATE healthcare.notification_outbox
       SET delivery_state = $2, attempt_count = $3, updated_at = now(),
           lease_owner = NULL, lease_expires_at = NULL
       WHERE idempotency_key = $1`,
      [key, updated.deliveryState, updated.attempts]
    );
    return { attempt: updated.attempts, deliveryState: updated.deliveryState };
  });
}

async function cancelNotificationInStore(pool, key) {
  return inTransaction(pool, async client => {
    const record = await lockNotification(client, key);
    const updated = cancelNotification([record], key)[0];
    await client.query(
      `UPDATE healthcare.notification_outbox
       SET delivery_state = $2, updated_at = now(), lease_owner = NULL, lease_expires_at = NULL
       WHERE idempotency_key = $1`,
      [key, updated.deliveryState]
    );
    return { deliveryState: updated.deliveryState };
  });
}

async function claimPendingNotifications(pool, workerId, limit = 20, leaseMs = 30000) {
  if (typeof workerId !== "string" || !workerId.trim()) throw new TypeError("Worker ID required");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError("Claim limit must be between 1 and 100");
  if (!Number.isInteger(leaseMs) || leaseMs < 1000 || leaseMs > 300000) throw new RangeError("Lease must be between 1000 and 300000 milliseconds");

  const result = await pool.query(
    `WITH candidates AS (
       SELECT idempotency_key
       FROM healthcare.notification_outbox
       WHERE delivery_state = 'queued'
         AND (lease_expires_at IS NULL OR lease_expires_at <= now())
       ORDER BY created_at, idempotency_key
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     UPDATE healthcare.notification_outbox AS item
     SET lease_owner = $2,
         lease_expires_at = now() + ($3::bigint * interval '1 millisecond'),
         updated_at = now()
     FROM candidates
     WHERE item.idempotency_key = candidates.idempotency_key
     RETURNING item.message_id, item.recipient_id, item.channel, item.priority,
               item.idempotency_key, item.template, item.is_simulated,
               item.attempt_count, item.lease_expires_at`,
    [limit, workerId, leaseMs]
  );
  return result.rows.map(row => ({
    messageId: row.message_id,
    recipientId: row.recipient_id,
    channel: row.channel,
    priority: row.priority,
    idempotencyKey: row.idempotency_key,
    template: row.template,
    isSimulated: row.is_simulated,
    attempt: row.attempt_count,
    leaseExpiresAt: new Date(row.lease_expires_at).toISOString()
  }));
}

async function getNotificationOutboxSummary(pool) {
  const result = await pool.query(
    `SELECT
       count(*) FILTER (WHERE delivery_state = 'queued') AS queued,
       count(*) FILTER (WHERE delivery_state = 'sent') AS sent,
       count(*) FILTER (WHERE delivery_state = 'delivered') AS delivered,
       count(*) FILTER (WHERE delivery_state = 'failed') AS failed,
       count(*) FILTER (WHERE delivery_state = 'cancelled') AS cancelled,
       count(*) FILTER (
         WHERE delivery_state = 'queued'
           AND (lease_expires_at IS NULL OR lease_expires_at <= now())
       ) AS claimable,
       min(created_at) FILTER (WHERE delivery_state = 'queued') AS oldest_queued_at
     FROM healthcare.notification_outbox`
  );
  const row = result.rows[0];
  return {
    queued: Number(row.queued),
    sent: Number(row.sent),
    delivered: Number(row.delivered),
    failed: Number(row.failed),
    cancelled: Number(row.cancelled),
    claimable: Number(row.claimable),
    oldestQueuedAt: row.oldest_queued_at ? new Date(row.oldest_queued_at).toISOString() : null
  };
}

async function getNotificationHistory(pool, key) {
  const record = await pool.query(
    "SELECT * FROM healthcare.notification_outbox WHERE idempotency_key = $1",
    [key]
  );
  if (!record.rowCount) throw new Error("Unknown notification");
  const receipts = await pool.query(
    "SELECT receipt_id, delivery_state, attempt, occurred_at FROM healthcare.notification_receipts WHERE idempotency_key = $1 ORDER BY occurred_at, receipt_id",
    [key]
  );
  return toRecord(record.rows[0], receipts.rows);
}

module.exports = {
  inTransaction,
  lockNotification,
  registerNotification,
  recordNotificationReceipt,
  retryNotificationInStore,
  cancelNotificationInStore,
  claimPendingNotifications,
  getNotificationHistory,
  getNotificationOutboxSummary
};
