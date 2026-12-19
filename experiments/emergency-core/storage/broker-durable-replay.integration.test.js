"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { consumeRaw } = require("./durable-worker-consumer");

test("durable consumer replays an uncommitted broker message after restart", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 120000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const suffix = randomUUID();
  const topic = "synthetic-replay-" + suffix;
  const groupId = "synthetic-replay-" + suffix;
  const kafka = new Kafka({clientId:"synthetic-replay-test",brokers:process.env.TEST_KAFKA_BROKERS.split(",")});
  const admin = kafka.admin();
  const producer = kafka.producer();
  const consumers = [];
  const event = {schemaVersion:1,isSimulated:true,id:"replay-"+suffix,deviceId:"demo-device",
    timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
  function waitForMessage(consumer, handle) {
    return new Promise((resolve,reject)=>{
      const timer = setTimeout(()=>reject(new Error("Timed out waiting for broker message")),45000);
      consumer.run({autoCommit:false,eachMessage:async ({partition,message})=>{
        try { const result = await handle(partition,message); clearTimeout(timer); resolve(result); }
        catch(error) { clearTimeout(timer); reject(error); }
      }}).catch(error=>{clearTimeout(timer);reject(error);});
    });
  }
  async function startConsumer() {
    const consumer = kafka.consumer({groupId});
    consumers.push(consumer);
    await consumer.connect();
    await consumer.subscribe({topic,fromBeginning:true});
    return consumer;
  }
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"002_worker_outbox.sql"),"utf8"));
    await admin.connect();
    await admin.createTopics({waitForLeaders:true,topics:[{topic,numPartitions:1,replicationFactor:1}]});
    await producer.connect();
    await producer.send({topic,messages:[{value:JSON.stringify(event)}]});
    const first = await startConsumer();
    const initial = await waitForMessage(first,async (partition,message)=>{
      return consumeRaw({pool,partition,message,commitOffsets:async()=>{}});
    });
    assert.equal(initial.duplicate,false);
    await first.stop();
    await first.disconnect();
    const second = await startConsumer();
    const replay = await waitForMessage(second,async (partition,message)=>{
      return consumeRaw({pool,partition,message,commitOffsets:async offsets=>{
        await second.commitOffsets(offsets.map(offset=>({...offset,topic})));
      }});
    });
    assert.equal(replay.duplicate,true);
    await second.stop();
    const rows = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1",[event.id]);
    assert.equal(Number(rows.rows[0].n),4);
    const offsets = await admin.fetchOffsets({groupId,topics:[topic]});
    assert.equal(offsets[0].partitions[0].offset,"1");
  } finally {
    for(const consumer of consumers) { try { await consumer.disconnect(); } catch (_) {} }
    await producer.disconnect();
    try { await admin.deleteTopics({topics:[topic]}); } catch (_) {}
    await admin.disconnect();
    await pool.end();
  }
});
