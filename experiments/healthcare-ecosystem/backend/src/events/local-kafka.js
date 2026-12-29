import { Kafka } from "kafkajs";
import { createBloodEventWorker } from "./blood-worker.js";

export function createLocalKafka(brokers, clientId = "rakshak-healthcare") {
  if (!Array.isArray(brokers) || !brokers.length ||
      brokers.some(broker => typeof broker !== "string" || !broker.trim()) ||
      typeof clientId !== "string" || !clientId.trim()) {
    throw new Error("INVALID_KAFKA_CONFIG");
  }
  return new Kafka({ clientId, brokers });
}

export async function startLocalBloodWorker({ brokers, clientId, pool, resolveRecipients, topic, groupId }) {
  const kafka = createLocalKafka(brokers, clientId);
  return createBloodEventWorker({ kafka, pool, resolveRecipients, topic, groupId });
}
