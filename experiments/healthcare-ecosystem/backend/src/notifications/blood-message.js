import { consumeBloodEvent } from "./consume-blood-event.js";

export async function processBloodMessage(pool, message, resolveRecipients) {
  if (!message || !Buffer.isBuffer(message.value)) throw new Error("INVALID_MESSAGE");
  let event;
  try {
    event = JSON.parse(message.value.toString("utf8"));
  } catch {
    throw new Error("INVALID_MESSAGE");
  }
  if (!event || typeof event.aggregateId !== "string" ||
      !Buffer.isBuffer(message.key) || message.key.toString("utf8") !== event.aggregateId) {
    throw new Error("INVALID_MESSAGE_KEY");
  }
  return consumeBloodEvent(pool, event, resolveRecipients);
}
