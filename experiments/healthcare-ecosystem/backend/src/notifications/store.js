import { randomUUID } from "node:crypto";
import { transaction } from "../storage/transaction.js";
import { planNotification } from "./plan.js";

export async function storeNotificationPlan(pool, event, recipientPersonId) {
  const plan = planNotification(event, recipientPersonId);
  return transaction(pool, async client => {
    const result = await client.query(
      `INSERT INTO notification.attempt
        (id, request_id, recipient_person_id, event_id, channel, purpose, status)
        VALUES ($1, $2, $3, $4, $5, $6, 'planned')
        ON CONFLICT (event_id, recipient_person_id, channel, purpose) DO NOTHING
        RETURNING id`,
      [randomUUID(), plan.requestId, plan.recipientPersonId, plan.eventId, plan.channel, plan.purpose]
    );
    return { created: result.rows.length === 1, id: result.rows[0]?.id ?? null, plan };
  });
}
