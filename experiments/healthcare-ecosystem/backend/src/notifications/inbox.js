import { randomUUID } from "node:crypto";
import { createRequestContextPool } from "../storage/request-context-pool.js";

export async function listInbox(pool, personId, limit = 25) {
  if (typeof personId !== "string" || !personId.trim()) throw new Error("INVALID_PERSON");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("INVALID_LIMIT");
  const scopedPool = createRequestContextPool(pool, { personId });
  const { rows } = await scopedPool.query(
    `WITH audit_record AS (
       INSERT INTO audit_outbox.event (
         id, event_type, actor_type, actor_person_id, resource_type,
         operation, outcome, occurred_at
       ) VALUES (
         $3, 'notification.inbox.viewed', 'person', $1,
         'notification_inbox', 'read', 'success', clock_timestamp()
       )
       RETURNING 1 AS inserted
     )
     SELECT a.id, a.request_id, a.purpose, a.channel, a.attempted_at, r.read_at
     FROM notification.attempt a
     LEFT JOIN notification.read_receipt r
       ON r.attempt_id = a.id
       AND r.recipient_person_id = a.recipient_person_id
     WHERE a.recipient_person_id = $1
       AND a.status = 'sent'
       AND a.channel = 'in_app'
     ORDER BY a.attempted_at DESC, a.id DESC
     LIMIT $2`,
    [personId, limit, randomUUID()]
  );
  return rows;
}
