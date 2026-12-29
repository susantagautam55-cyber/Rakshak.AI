import { transaction } from "../storage/transaction.js";
import { notificationOutcome } from "./outcome.js";
import { appendAuditOutboxEvent } from "../storage/audit-outbox.js";

export async function recordNotificationOutcome(pool, attemptId, outcome) {
  if (typeof attemptId !== "string" || !attemptId.trim()) throw new Error("INVALID_ATTEMPT_ID");
  notificationOutcome("planned", outcome);
  return transaction(pool, async client => {
    const found = await client.query(
      "SELECT id, status FROM notification.attempt WHERE id = $1",
      [attemptId]
    );
    const attempt = found.rows[0];
    if (!attempt) throw new Error("ATTEMPT_NOT_FOUND");
    if (attempt.status === outcome) return { attempt, changed: false };
    const status = notificationOutcome(attempt.status, outcome);
    const updated = await client.query(
      `UPDATE notification.attempt SET status = $2, attempted_at = clock_timestamp()
       WHERE id = $1 AND status = 'planned'
       RETURNING id, status`,
      [attemptId, status]
    );
    if (updated.rows.length) {
      await appendAuditOutboxEvent(client, {
        eventType: "notification.delivery.outcome",
        sourceEventId: attemptId,
        actorType: "service",
        resourceType: "notification_attempt",
        resourceId: attemptId,
        operation: "delivery_outcome",
        outcome: status === "sent" ? "success" : "failure",
        reasonCode: status
      });
      return { attempt: updated.rows[0], changed: true };
    }

    const latest = await client.query(
      "SELECT id, status FROM notification.attempt WHERE id = $1",
      [attemptId]
    );
    const current = latest.rows[0];
    if (!current) throw new Error("ATTEMPT_NOT_FOUND");
    if (current.status === outcome) return { attempt: current, changed: false };
    notificationOutcome(current.status, outcome);
    throw new Error("NOTIFICATION_OUTCOME_CONFLICT");
  });
}
