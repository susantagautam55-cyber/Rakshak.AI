"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { enqueueEvent } = require("./worker-outbox");
const { publishNext } = require("./outbox-publisher");

test("synthetic outbox resumes after publication acknowledgement loss", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 120000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const kafka = new Kafka({clientId:"synthetic-outbox-test",brokers:process.env.TEST_KAFKA_BROKERS.split(",")});
  const producer = kafka.producer();
  const admin = kafka.admin();
  const event = {schemaVersion:1,isSimulated:true,id:"publisher-demo",deviceId:"demo-device",
    timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
  const sent = [];
  try {
    await pool.query("DELETE FROM synthetic_worker_outbox");
    await pool.query("DELETE FROM synthetic_worker_events");
    await enqueueEvent(pool,event);
    await admin.connect();
    await admin.createTopics({waitForLeaders:true,topics:["decoded.events","incidents","dispatch.commands","telemetry"].map(topic=>({topic,numPartitions:1,replicationFactor:1}))});
    await producer.connect();
    const unreliable = {send:async request=>{
      await producer.send(request);
      sent.push(request.topic);
      throw new Error("Simulated acknowledgement loss");
    }};
    await assert.rejects(publishNext(pool,unreliable),/acknowledgement loss/);
    const pending = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE published_at IS NULL");
    assert.equal(Number(pending.rows[0].n),4);
    const reliable = {send:async request=>{await producer.send(request); sent.push(request.topic);}};
    for(let i=0;i<4;i++) assert.equal((await publishNext(pool,reliable)).stageIndex,i);
    assert.equal(await publishNext(pool,reliable),null);
    assert.deepEqual(sent,["decoded.events","decoded.events","incidents","dispatch.commands","telemetry"]);
    const done = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE published_at IS NOT NULL");
    assert.equal(Number(done.rows[0].n),4);
  } finally {
    await producer.disconnect();
    await admin.disconnect();
    await pool.end();
  }
});
