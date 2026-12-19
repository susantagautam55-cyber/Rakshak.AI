"use strict";

const { Kafka } = require("kafkajs");
const { Pool } = require("pg");
const { queueCandidate } = require("./candidate-review");

async function main() {
  if (!process.env.SYNTHETIC_DATABASE_URL) throw new Error("Set SYNTHETIC_DATABASE_URL to a disposable database");
  const pool = new Pool({ connectionString: process.env.SYNTHETIC_DATABASE_URL });
  const kafka = new Kafka({
    clientId: "rakshak-synthetic-review",
    brokers: (process.env.KAFKA_BROKERS || "localhost:9092").split(",")
  });
  const consumer = kafka.consumer({ groupId: "rakshak-synthetic-review-v1" });
  let stopping = false;

  async function stop() {
    if (stopping) return;
    stopping = true;
    try { await consumer.disconnect(); } finally { await pool.end(); }
  }

  process.once("SIGINT", () => stop().catch(console.error));
  process.once("SIGTERM", () => stop().catch(console.error));

  try {
    await consumer.connect();
    await consumer.subscribe({ topic: "incidents", fromBeginning: true });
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
    await stop();
    throw error;
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
