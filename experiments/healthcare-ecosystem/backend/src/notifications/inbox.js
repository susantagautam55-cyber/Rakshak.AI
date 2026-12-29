import { randomUUID } from "node:crypto";
import { appendAuditOutboxEvent } from "../storage/audit-outbox.js";
import { transaction } from "../storage/transaction.js";

export async function listInbox(pool, personId, limit = 25) {
  if (typeof personId !== "string" || !personId.trim()) throw new Error("INVALID_PERSON");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("INVALID_LIMIT");
  return transaction(pool, async client => {
    await client.query(
      "SELECT set_config('rakshak.person_id', $1, true)",
      [personId]
    );
    await appendAuditOutboxEvent(client, {
      id: randomUUID(),
      eventType: "notification.inbox.viewed",
      actorType: "person",
      actorPersonId: personId,
      resourceType: "notification_inbox",
      resourceId: null,
      operation: "read",
      outcome: "success",
      reasonCode: "inbox_viewed"
    });
    const { rows } = await client.query(
      `SELECT a.id, a.request_id, a.purpose, a.channel, a.attempted_at, r.read_at
       FROM notification.attempt a
       LEFT JOIN notification.read_receipt r
         ON r.attempt_id = a.id
         AND r.recipient_person_id = a.recipient_person_id
       WHERE a.recipient_person_id = $1
         AND a.status = 'sent'
         AND a.channel = 'in_app'
       ORDER BY a.attempted_at DESC, a.id DESC
       LIMIT $2`,
      [personId, limit]
    );
    return rows;
  });
}
