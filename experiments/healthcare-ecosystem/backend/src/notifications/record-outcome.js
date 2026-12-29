import { transaction } from "../storage/transaction.js";
import { notificationOutcome } from "./outcome.js";

export async function recordNotificationOutcome(pool, attemptId, outcome) {
  if (typeof attemptId !== "string" || !attemptId.trim()) throw new Error("INVALID_ATTEMPT_ID");
  notificationOutcome("planned", outcome);
  return transaction(pool, async client => {
    const found = await client.query(
      "SELECT id, status FROM notification.attempt WHERE id = $1 FOR UPDATE",
      [attemptId]
    );
    const attempt = found.rows[0];
    if (!attempt) throw new Error("ATTEMPT_NOT_FOUND");
    if (attempt.status === outcome) return { attempt, changed: false };
    const status = notificationOutcome(attempt.status, outcome);
    const updated = await client.query(
      `UPDATE notification.attempt SET status = $2, attempted_at = clock_timestamp()
       WHERE id = $1 RETURNING id, status`,
      [attemptId, status]
    );
    return { attempt: updated.rows[0], changed: true };
  });
}
