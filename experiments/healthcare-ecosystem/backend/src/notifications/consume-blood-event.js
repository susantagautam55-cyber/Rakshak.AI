import { planNotification } from "./plan.js";
import { storeNotificationPlan } from "./store.js";

export async function consumeBloodEvent(pool, event, resolveRecipients) {
  planNotification(event, "validation");
  if (typeof resolveRecipients !== "function") throw new Error("RECIPIENT_RESOLVER_REQUIRED");
  const recipients = await resolveRecipients(event);
  if (!Array.isArray(recipients) || recipients.some(id => typeof id !== "string" || !id.trim())) {
    throw new Error("INVALID_RECIPIENTS");
  }
  const unique = [...new Set(recipients)];
  let created = 0;
  let existing = 0;
  for (const recipient of unique) {
    const result = await storeNotificationPlan(pool, event, recipient);
    if (result.created) created++;
    else existing++;
  }
  return { created, existing };
}
