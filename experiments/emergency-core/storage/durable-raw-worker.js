"use strict";

const { Kafka } = require("kafkajs");
const { Pool } = require("pg");
const { consumeRaw } = require("./durable-worker-consumer");
const { createShutdown } = require("./consumer-shutdown");

async function main() {
  if (!process.env.SYNTHETIC_DATABASE_URL) throw new Error("Set SYNTHETIC_DATABASE_URL to a disposable database");
  const pool = new Pool({ connectionString: process.env.SYNTHETIC_DATABASE_URL });
  const kafka = new Kafka({
    clientId: "rakshak-synthetic-durable-raw",
    brokers: (process.env.KAFKA_BROKERS || "localhost:9092").split(",")
  });
  const consumer = kafka.consumer({ groupId: "rakshak-synthetic-durable-raw-v1" });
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
    await pool.query("SELECT 1 FROM synthetic_worker_events LIMIT 1");
    await pool.query("SELECT 1 FROM synthetic_worker_outbox LIMIT 1");
    if (stopRequested) return;
    await consumer.connect();
    if (stopRequested) return;
    await consumer.subscribe({ topic: "raw.incoming", fromBeginning: true });
    if (stopRequested) return;
    await consumer.run({
      autoCommit: false,
      eachMessage: async ({ partition, message }) => {
        await consumeRaw({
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
