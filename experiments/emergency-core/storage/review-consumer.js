"use strict";

const { Kafka } = require("kafkajs");
const { Pool } = require("pg");
const { queueCandidate } = require("./candidate-review");
const { createShutdown } = require("./consumer-shutdown");

async function main() {
  if (!process.env.SYNTHETIC_DATABASE_URL) throw new Error("Set SYNTHETIC_DATABASE_URL to a disposable database");
  const pool = new Pool({ connectionString: process.env.SYNTHETIC_DATABASE_URL });
  const kafka = new Kafka({
    clientId: "rakshak-synthetic-review",
    brokers: (process.env.KAFKA_BROKERS || "localhost:9092").split(",")
  });
  const consumer = kafka.consumer({ groupId: "rakshak-synthetic-review-v1" });
  const stop = createShutdown({ consumer, pool });
  let stopRequested = false;

  function requestStop() {
    stopRequested = true;
    return stop();
  }

  function handleSignal() {
    requestStop().catch(error => {
      console.error("Consumer shutdown failed:", error);
      process.exitCode = 1;
    });
  }

  process.once("SIGINT", handleSignal);
  process.once("SIGTERM", handleSignal);

  try {
    await consumer.connect();
    if (stopRequested) return;
    await consumer.subscribe({ topic: "incidents", fromBeginning: true });
    if (stopRequested) return;
    await consumer.run({
      autoCommit: false,
      eachMessage: async ({ partition, message }) => {
        await queueCandidate({
          pool, partition, message,
          commitOffsets: offsets => consumer.commitOffsets(offsets)
        });
      }
    });
  } catch (error) {
    try {
      await requestStop();
    } catch (cleanupError) {
      console.error("Consumer cleanup failed:", cleanupError);
    }
    throw error;
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
