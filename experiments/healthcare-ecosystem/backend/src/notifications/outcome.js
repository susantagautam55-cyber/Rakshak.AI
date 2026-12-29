export function notificationOutcome(current, outcome) {
  if (current !== "planned") throw new Error("INVALID_NOTIFICATION_STATE");
  if (!["sent", "failed"].includes(outcome)) throw new Error("INVALID_NOTIFICATION_OUTCOME");
  return outcome;
}
