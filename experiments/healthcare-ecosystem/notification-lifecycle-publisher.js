"use strict";

const { randomUUID } = require("node:crypto");

async function publishLifecycleNext(pool, producer, leaseMs = 30000) {
  if (!producer || typeof producer.send !== "function") throw new TypeError("Kafka producer required");
  if (!Number.isInteger(leaseMs) || leaseMs < 1000 || leaseMs > 300000) {
    throw new RangeError("Invalid lease duration");
  }
  const token = randomUUID();
  const claim = await pool.query(
    `WITH candidate AS (
       SELECT event_id FROM healthcare.notification_lifecycle_journal
       WHERE published_at IS NULL AND (lease_expires_at IS NULL OR lease_expires_at <= now())
       ORDER BY created_at, event_id LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE healthcare.notification_lifecycle_journal AS item
     SET lease_token = $1, lease_expires_at = now() + ($2::bigint * interval '1 millisecond'),
         publish_attempts = publish_attempts + 1
     FROM candidate WHERE item.event_id = candidate.event_id
     RETURNING item.event_id, item.payload, item.publish_attempts`,
    [token, leaseMs]
  );
  if (!claim.rowCount) return null;
  const event = claim.rows[0];
  await producer.send({
    topic: "healthcare.notification.lifecycle",
    acks: -1,
    messages: [{ key: event.event_id, value: JSON.stringify(event.payload) }]
  });
  const completed = await pool.query(
    `UPDATE healthcare.notification_lifecycle_journal
     SET published_at = now(), lease_token = NULL, lease_expires_at = NULL
     WHERE event_id = $1 AND lease_token = $2 AND published_at IS NULL AND lease_expires_at > now()`,
    [event.event_id, token]
  );
  if (completed.rowCount !== 1) throw new Error("Lifecycle lease lost after Kafka acknowledgement");
  return { eventId: event.event_id, publishAttempt: event.publish_attempts };
}

module.exports = { publishLifecycleNext };
