"use strict";

const { randomUUID } = require("node:crypto");

async function publishNext(pool, producer, workerId, leaseMs = 30000) {
  if (!producer || typeof producer.send !== "function") throw new TypeError("Kafka producer required");
  if (typeof workerId !== "string" || !workerId.trim()) throw new TypeError("Worker ID required");
  if (!Number.isInteger(leaseMs) || leaseMs < 1000 || leaseMs > 300000) {
    throw new RangeError("Lease must be between 1000 and 300000 milliseconds");
  }

  const leaseToken = randomUUID();
  const claimed = await pool.query(
    `WITH candidate AS (
       SELECT event_id
       FROM healthcare.notification_events_outbox
       WHERE published_at IS NULL
         AND (lease_expires_at IS NULL OR lease_expires_at <= now())
       ORDER BY created_at, event_id
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     )
     UPDATE healthcare.notification_events_outbox AS item
     SET lease_owner = $1,
         lease_token = $2,
         lease_expires_at = now() + ($3::bigint * interval '1 millisecond'),
         publish_attempts = publish_attempts + 1
     FROM candidate
     WHERE item.event_id = candidate.event_id
     RETURNING item.event_id, item.event_type, item.topic, item.payload,
               item.publish_attempts, item.lease_expires_at`,
    [workerId, leaseToken, leaseMs]
  );
  if (!claimed.rowCount) return null;

  const event = claimed.rows[0];
  await producer.send({
    topic: event.topic,
    acks: -1,
    messages: [{
      key: event.event_id,
      value: JSON.stringify(event.payload)
    }]
  });

  const completed = await pool.query(
    `UPDATE healthcare.notification_events_outbox
     SET published_at = now(), lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
     WHERE event_id = $1 AND lease_token = $2
       AND published_at IS NULL AND lease_expires_at > now()`,
    [event.event_id, leaseToken]
  );
  if (completed.rowCount !== 1) throw new Error("Event lease lost after Kafka acknowledgement");

  return {
    eventId: event.event_id,
    eventType: event.event_type,
    topic: event.topic,
    publishAttempt: event.publish_attempts
  };
}

module.exports = { publishNext };
