const purposes = new Map([
  ["healthcare.blood.request.submitted", "review_request"],
  ["healthcare.blood.request.acknowledged", "request_update"],
  ["healthcare.blood.request.coordinating", "request_update"],
  ["healthcare.blood.request.ready_for_collection", "request_update"],
  ["healthcare.blood.request.closed", "request_update"],
  ["healthcare.blood.request.cancelled", "request_update"],
  ["healthcare.blood.request.expired", "request_update"]
]);

export function planNotification(event, recipientPersonId, channel = "in_app") {
  if (!event || event.schemaVersion !== 1 || typeof event.eventId !== "string" ||
      !event.eventId || typeof event.aggregateId !== "string" || !event.aggregateId ||
      !event.payload || event.payload.requestId !== event.aggregateId) {
    throw new Error("INVALID_EVENT");
  }
  if (typeof recipientPersonId !== "string" || !recipientPersonId.trim()) {
    throw new Error("INVALID_RECIPIENT");
  }
  if (channel !== "in_app") throw new Error("UNSUPPORTED_CHANNEL");
  const purpose = purposes.get(event.eventType);
  if (!purpose) throw new Error("UNSUPPORTED_EVENT");
  return {
    eventId: event.eventId,
    requestId: event.aggregateId,
    recipientPersonId,
    channel,
    purpose,
    status: "planned"
  };
}
