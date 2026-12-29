import { createBloodEventHandler } from "./blood-transport.js";

export async function startBloodEventConsumer(consumer, topic, pool, resolveRecipients) {
  if (!consumer || typeof consumer.subscribe !== "function" || typeof consumer.run !== "function" ||
      typeof consumer.commitOffsets !== "function" || typeof topic !== "string" || !topic.trim()) {
    throw new Error("INVALID_CONSUMER");
  }
  const handle = createBloodEventHandler(pool, resolveRecipients);
  await consumer.subscribe({ topic, fromBeginning: false });
  await consumer.run({
    autoCommit: false,
    eachMessage: async ({ topic: receivedTopic, partition, message }) => {
      if (receivedTopic !== topic) throw new Error("UNEXPECTED_TOPIC");
      await handle({ message });
      await consumer.commitOffsets([{
        topic: receivedTopic,
        partition,
        offset: (BigInt(message.offset) + 1n).toString()
      }]);
    }
  });
}
