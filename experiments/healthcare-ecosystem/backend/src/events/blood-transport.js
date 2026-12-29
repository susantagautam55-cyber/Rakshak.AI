import { processBloodMessage } from "../notifications/blood-message.js";

export function createBloodEventPublisher(producer, topic) {
  if (!producer || typeof producer.send !== "function" || typeof topic !== "string" || !topic.trim()) {
    throw new Error("INVALID_TRANSPORT");
  }
  return async event => {
    if (!event || typeof event.aggregateId !== "string" || !event.aggregateId || !event.eventId) {
      throw new Error("INVALID_EVENT");
    }
    await producer.send({
      topic,
      messages: [{ key: event.aggregateId, value: JSON.stringify(event) }]
    });
  };
}

export function createBloodEventHandler(pool, resolveRecipients) {
  if (typeof resolveRecipients !== "function") throw new Error("RECIPIENT_RESOLVER_REQUIRED");
  return async ({ message }) => processBloodMessage(pool, message, resolveRecipients);
}
