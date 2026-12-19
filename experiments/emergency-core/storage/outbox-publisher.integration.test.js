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
    const { spawn } = require("node:child_process");
    const { randomUUID } = require("node:crypto");
    const crashEvent = {...event,id:"inflight-"+randomUUID()};
    await enqueueEvent(pool,crashEvent);
    const script = `
      const {Pool}=require("pg");
      const {Kafka}=require("kafkajs");
      const {publishNext}=require(${JSON.stringify(require.resolve("./outbox-publisher"))});
      (async()=>{
        const pool=new Pool({connectionString:process.env.TEST_DATABASE_URL});
        const producer=new Kafka({clientId:"synthetic-crash",brokers:process.env.TEST_KAFKA_BROKERS.split(",")}).producer();
        await producer.connect();
        await publishNext(pool,{send:async request=>{
          await producer.send(request);
          process.kill(process.pid,"SIGKILL");
          return new Promise(()=>{});
        }});
        process.exit(2);
      })().catch(()=>process.exit(3));
    `;
    const child=spawn(process.execPath,["-e",script],{env:process.env,stdio:"inherit"});
    const exit=await new Promise((resolve,reject)=>{
      child.once("error",reject);
      child.once("exit",(code,signal)=>resolve({code,signal}));
    });
    assert.equal(exit.signal,"SIGKILL");
    const pendingCrash=await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1 AND published_at IS NULL",[crashEvent.id]);
    assert.equal(Number(pendingCrash.rows[0].n),4);
    for(let i=0;i<4;i++) assert.equal((await publishNext(pool,reliable)).eventId,crashEvent.id);
    const completedCrash=await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1 AND published_at IS NOT NULL",[crashEvent.id]);
    assert.equal(Number(completedCrash.rows[0].n),4);
    const { stages } = require("../events");
    const { consumeCandidate } = require("./candidate-consumer");
    const candidate = stages(crashEvent).find(stage=>stage.topic==="incidents");
    const message = {offset:"0",value:Buffer.from(JSON.stringify(candidate.value))};
    const offsets = [];
    const consume = () => consumeCandidate({pool,partition:0,message,
      commitOffsets:async value=>{offsets.push(value);}});
    assert.equal((await consume()).duplicate,false);
    assert.equal((await consume()).duplicate,true);
    const history = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[crashEvent.id]);
    assert.equal(Number(history.rows[0].n),1);
    assert.equal(offsets.length,2);
    const retryEvent = {...event,id:"offset-retry-"+randomUUID()};
    const retryCandidate = stages(retryEvent).find(stage=>stage.topic==="incidents");
    const retryMessage = {offset:"7",value:Buffer.from(JSON.stringify(retryCandidate.value))};
    await assert.rejects(consumeCandidate({pool,partition:0,message:retryMessage,
      commitOffsets:async()=>{throw new Error("Simulated offset commit failure");}}),/offset commit failure/);
    const retriedOffsets = [];
    const retried = await consumeCandidate({pool,partition:0,message:retryMessage,
      commitOffsets:async value=>{retriedOffsets.push(value);}});
    assert.equal(retried.duplicate,true);
    assert.deepEqual(retriedOffsets,[[{topic:"incidents",partition:0,offset:"8"}]]);
    const retryHistory = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[retryEvent.id]);
    assert.equal(Number(retryHistory.rows[0].n),1);
    const conflicting = {...retryCandidate.value,timestamp:"2026-01-02T00:00:00Z"};
    let conflictAcknowledged = false;
    await assert.rejects(consumeCandidate({pool,partition:0,
      message:{offset:"8",value:Buffer.from(JSON.stringify(conflicting))},
      commitOffsets:async()=>{conflictAcknowledged=true;}}),/Conflicting event ID/);
    assert.equal(conflictAcknowledged,false);
    const unchanged = await pool.query("SELECT revision FROM synthetic_incidents WHERE incident_id=$1",[retryEvent.id]);
    assert.equal(Number(unchanged.rows[0].revision),1);
    const unchangedHistory = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[retryEvent.id]);
    assert.equal(Number(unchangedHistory.rows[0].n),1);




  } finally {
    await producer.disconnect();
    await admin.disconnect();
    await pool.end();
  }
});
