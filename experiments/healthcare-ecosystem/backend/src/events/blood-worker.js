import { publishPending } from "./publisher.js";
import { createBloodEventPublisher } from "./blood-transport.js";
import { startBloodEventConsumer } from "./blood-consumer.js";

export async function createBloodEventWorker({
  kafka, bloodOutboxPool, notificationWorkerPool, resolveRecipients, topic, groupId
}) {
  if (!kafka || typeof kafka.producer !== "function" || typeof kafka.consumer !== "function" ||
      !bloodOutboxPool || typeof bloodOutboxPool.connect !== "function" ||
      !notificationWorkerPool || typeof notificationWorkerPool.connect !== "function" ||
      bloodOutboxPool === notificationWorkerPool ||
      typeof topic !== "string" || !topic.trim() || typeof groupId !== "string" || !groupId.trim() ||
      typeof resolveRecipients !== "function") throw new Error("INVALID_WORKER_CONFIG");
  const producer = kafka.producer();
  const consumer = kafka.consumer({ groupId });
  const publish = createBloodEventPublisher(producer, topic);
  let producerConnected = false;
  let consumerConnected = false;
  let running = false;
  let closed = false;
  async function stop() {
    if (closed) return;
    closed = true;
    running = false;
    try {
      if (consumerConnected) await consumer.disconnect();
    } finally {
      if (producerConnected) await producer.disconnect();
    }
  }
  try {
    await producer.connect();
    producerConnected = true;
    await consumer.connect();
    consumerConnected = true;
    await startBloodEventConsumer(consumer, topic, notificationWorkerPool, resolveRecipients);
    running = true;
  } catch (error) {
    await stop();
    throw error;
  }
  return {
    async publishBatch(limit = 50) {
      if (!running) throw new Error("WORKER_STOPPED");
      return publishPending(bloodOutboxPool, publish, limit);
    },
    stop
  };
}
