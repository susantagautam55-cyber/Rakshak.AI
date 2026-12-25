"use strict";

const { inTransaction, lockNotification } = require("./notification-postgres");
const { lifecycleEvent } = require("./notification-lifecycle-events");

async function applyLifecycle(pool, key, action, details) {
  return inTransaction(pool, async client => {
    const record = await lockNotification(client, key);
    if (action === "retry" && (!details || details.expectedAttempt !== record.attempts)) {
      throw new Error("Stale or unknown retry attempt");
    }
    const result = lifecycleEvent(record, action, details);
    if (result.duplicate) return { duplicate: true, record: result.record, event: null };

    if (action === "receipt") {
      const at = new Date(details.at).toISOString();
      await client.query(
        `INSERT INTO healthcare.notification_receipts
          (idempotency_key, receipt_id, delivery_state, attempt, occurred_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [key, details.id, details.state, details.attempt, at]
      );
    }
    await client.query(
      `UPDATE healthcare.notification_outbox
       SET delivery_state = $2, attempt_count = $3, updated_at = now(),
           lease_owner = NULL, lease_expires_at = NULL
       WHERE idempotency_key = $1`,
      [key, result.record.deliveryState, result.record.attempts]
    );
    await client.query(
      `INSERT INTO healthcare.notification_lifecycle_journal
        (event_id, idempotency_key, event_type, payload)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [result.event.eventId, key, result.event.eventType, JSON.stringify(result.event)]
    );
    return result;
  });
}

module.exports = { applyLifecycle };
