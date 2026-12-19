"use strict";
const { Kafka } = require("kafkajs");
const { Pool } = require("pg");
const { consumeRaw } = require("./durable-worker-consumer");

async function main() {
  if (!process.env.SYNTHETIC_DATABASE_URL) throw new Error("Set SYNTHETIC_DATABASE_URL to a disposable database");
  const pool = new Pool({connectionString:process.env.SYNTHETIC_DATABASE_URL});
  const kafka = new Kafka({clientId:"rakshak-synthetic-durable-raw",
    brokers:(process.env.KAFKA_BROKERS || "localhost:9092").split(",")});
  const consumer = kafka.consumer({groupId:"rakshak-synthetic-durable-raw-v1"});
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    try { await consumer.disconnect(); } finally { await pool.end(); }
  }
  process.once("SIGINT",()=>stop().catch(error=>{console.error(error.message);process.exitCode=1;}));
  process.once("SIGTERM",()=>stop().catch(error=>{console.error(error.message);process.exitCode=1;}));
  try {
    await pool.query("SELECT 1 FROM synthetic_worker_events LIMIT 1");
    await pool.query("SELECT 1 FROM synthetic_worker_outbox LIMIT 1");
    await consumer.connect();
    await consumer.subscribe({topic:"raw.incoming",fromBeginning:true});
    await consumer.run({autoCommit:false,eachMessage:async({partition,message})=>{
      await consumeRaw({pool,partition,message,commitOffsets:offsets=>consumer.commitOffsets(offsets)});
    }});
  } catch(error) {
    await stop();
    throw error;
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
