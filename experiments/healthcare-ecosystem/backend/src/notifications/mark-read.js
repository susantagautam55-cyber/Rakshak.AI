import { transaction } from "../storage/transaction.js";
import { appendAuditOutboxEvent } from "../storage/audit-outbox.js";

export async function markNotificationRead(pool, attemptId, recipientPersonId) {
  if (typeof attemptId !== "string" || !attemptId.trim() ||
      typeof recipientPersonId !== "string" || !recipientPersonId.trim()) {
    throw new Error("INVALID_READ_INPUT");
  }
  return transaction(pool, async client => {
    await client.query(
      "SELECT set_config('rakshak.person_id', $1, true)",
      [recipientPersonId]
    );
    const found = await client.query(
      `SELECT id, status FROM notification.attempt
       WHERE id = $1 AND recipient_person_id = $2`,
      [attemptId, recipientPersonId]
    );
    const attempt = found.rows[0];
    if (!attempt) throw new Error("NOTIFICATION_NOT_FOUND");
    if (attempt.status !== "sent") throw new Error("NOTIFICATION_NOT_SENT");
    const inserted = await client.query(
      `INSERT INTO notification.read_receipt (attempt_id, recipient_person_id)
       VALUES ($1, $2) ON CONFLICT (attempt_id) DO NOTHING RETURNING read_at`,
      [attemptId, recipientPersonId]
    );
    if (inserted.rows.length) {
      await appendAuditOutboxEvent(client, {
        eventType: "notification.inbox.item_read",
        sourceEventId: attemptId,
        actorType: "person",
        actorPersonId: recipientPersonId,
        resourceType: "notification_attempt",
        resourceId: attemptId,
        operation: "read",
        outcome: "success",
        reasonCode: "read"
      });
      return { created: true, readAt: inserted.rows[0].read_at };
    }
    const existing = await client.query(
      `SELECT read_at FROM notification.read_receipt
       WHERE attempt_id = $1 AND recipient_person_id = $2`,
      [attemptId, recipientPersonId]
    );
    return { created: false, readAt: existing.rows[0].read_at };
  });
}
