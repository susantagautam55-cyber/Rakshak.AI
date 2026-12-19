"use strict";
const { Kafka } = require("kafkajs");
const { Pool } = require("pg");
const { setTimeout: delay } = require("node:timers/promises");
const { publishNext } = require("./outbox-publisher");

async function main() {
  if (!process.env.SYNTHETIC_DATABASE_URL) throw new Error("Set SYNTHETIC_DATABASE_URL to a disposable database");
  const pool = new Pool({connectionString:process.env.SYNTHETIC_DATABASE_URL});
  const kafka = new Kafka({clientId:"rakshak-synthetic-outbox",
    brokers:(process.env.KAFKA_BROKERS || "localhost:9092").split(",")});
  const producer = kafka.producer();
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT",stop);
  process.once("SIGTERM",stop);
  try {
    await pool.query("SELECT 1 FROM synthetic_worker_outbox LIMIT 1");
    await producer.connect();
    while (!controller.signal.aborted) {
      try {
        const published = await publishNext(pool,producer);
        if (!published) await delay(500,undefined,{signal:controller.signal});
      } catch(error) {
        if (controller.signal.aborted) break;
        console.error("Synthetic outbox retry:",error.message);
        await delay(1000,undefined,{signal:controller.signal}).catch(e=>{
          if (e.name !== "AbortError") throw e;
        });
      }
    }
  } finally {
    process.removeListener("SIGINT",stop);
    process.removeListener("SIGTERM",stop);
    try { await producer.disconnect(); } finally { await pool.end(); }
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
