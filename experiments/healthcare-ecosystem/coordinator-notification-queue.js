"use strict";

const states = ["queued", "sent", "delivered", "failed", "cancelled"];

async function listCoordinatorNotifications(pool, { limit = 25, after = null, state = null } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError("Invalid page limit");
  if (after !== null && (typeof after !== "string" || !after.trim())) throw new TypeError("Invalid cursor");
  if (state !== null && !states.includes(state)) throw new TypeError("Invalid delivery state");
  const result = await pool.query(
    `SELECT idempotency_key, message_id, recipient_id, channel, priority, template,
            delivery_state, attempt_count
     FROM healthcare.notification_outbox
     WHERE is_simulated = true
       AND ($1::text IS NULL OR idempotency_key > $1)
       AND ($2::text IS NULL OR delivery_state = $2)
     ORDER BY idempotency_key
     LIMIT $3`, [after, state, limit + 1]
  );
  const hasMore = result.rows.length > limit;
  const rows = result.rows.slice(0, limit);
  return {
    isSimulated: true,
    items: rows.map(row => ({
      key: row.idempotency_key,
      messageId: row.message_id,
      recipientId: row.recipient_id,
      channel: row.channel,
      priority: row.priority,
      template: row.template,
      deliveryState: row.delivery_state,
      attempt: row.attempt_count
    })),
    nextCursor: hasMore ? rows[rows.length - 1].idempotency_key : null
  };
}

module.exports = { listCoordinatorNotifications };
