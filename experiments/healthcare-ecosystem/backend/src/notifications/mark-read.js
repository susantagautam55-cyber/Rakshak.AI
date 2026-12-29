import { transaction } from "../storage/transaction.js";

export async function markNotificationRead(pool, attemptId, recipientPersonId) {
  if (typeof attemptId !== "string" || !attemptId.trim() ||
      typeof recipientPersonId !== "string" || !recipientPersonId.trim()) {
    throw new Error("INVALID_READ_INPUT");
  }
  return transaction(pool, async client => {
    const found = await client.query(
      `SELECT id, status FROM integration.notification_attempt
       WHERE id = $1 AND recipient_person_id = $2 FOR UPDATE`,
      [attemptId, recipientPersonId]
    );
    const attempt = found.rows[0];
    if (!attempt) throw new Error("NOTIFICATION_NOT_FOUND");
    if (attempt.status !== "sent") throw new Error("NOTIFICATION_NOT_SENT");
    const inserted = await client.query(
      `INSERT INTO integration.notification_read (attempt_id)
       VALUES ($1) ON CONFLICT (attempt_id) DO NOTHING RETURNING read_at`,
      [attemptId]
    );
    if (inserted.rows.length) return { created: true, readAt: inserted.rows[0].read_at };
    const existing = await client.query(
      "SELECT read_at FROM integration.notification_read WHERE attempt_id = $1",
      [attemptId]
    );
    return { created: false, readAt: existing.rows[0].read_at };
  });
}
