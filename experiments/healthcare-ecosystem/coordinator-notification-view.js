"use strict";

async function getCoordinatorNotificationView(pool, key, limit = 50) {
  if (typeof key !== "string" || !key.trim()) throw new TypeError("Notification key required");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError("Invalid history limit");
  const result = await pool.query(
    `SELECT n.message_id, n.recipient_id, n.channel, n.priority, n.template,
            n.delivery_state, n.attempt_count, n.is_simulated,
            h.event_id, h.event_type, h.payload, h.created_at, h.total
     FROM healthcare.notification_outbox n
     LEFT JOIN LATERAL (
       SELECT event_id, event_type, payload, created_at, count(*) OVER () AS total
       FROM healthcare.notification_lifecycle_journal
       WHERE idempotency_key = n.idempotency_key
       ORDER BY created_at DESC, event_id DESC LIMIT $2
     ) h ON true
     WHERE n.idempotency_key = $1 AND n.is_simulated = true
     ORDER BY h.created_at DESC, h.event_id DESC`, [key, limit]
  );
  if (!result.rowCount) return null;
  const row = result.rows[0];
  const history = result.rows.filter(r => r.event_id !== null).map(r => ({
    eventId: r.event_id,
    eventType: r.event_type,
    occurredAt: r.payload.occurredAt,
    attempt: r.payload.data.attempt,
    deliveryState: r.payload.data.deliveryState
  }));
  const total = Number(row.total || 0);
  return {
    isSimulated: true,
    messageId: row.message_id,
    recipientId: row.recipient_id,
    channel: row.channel,
    priority: row.priority,
    template: row.template,
    deliveryState: row.delivery_state,
    attempt: row.attempt_count,
    history,
    omittedHistory: Math.max(0, total - history.length)
  };
}

module.exports = { getCoordinatorNotificationView };
