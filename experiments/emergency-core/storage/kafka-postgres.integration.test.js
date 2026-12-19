"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { stages } = require("../events");
const { consumeCandidate } = require("./candidate-consumer");

test("Kafka redelivery after database commit is idempotent", {
  skip: !process.env.TEST_KAFKA_BROKERS || !process.env.TEST_DATABASE_URL,
  timeout: 120000
}, async () => {
  const { Kafka } = require("kafkajs");
  const { Pool } = require("pg");
  const kafka = new Kafka({clientId:"synthetic-integration", brokers:process.env.TEST_KAFKA_BROKERS.split(",")});
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const admin = kafka.admin(), producer = kafka.producer();
  const groupId = "synthetic-storage-integration";
  const event = {schemaVersion:1,isSimulated:true,id:"broker-demo",deviceId:"demo-device",
    timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
  let consumer;
  async function receive(loseAck) {
    consumer = kafka.consumer({groupId});
    await consumer.connect();
    await consumer.subscribe({topic:"incidents",fromBeginning:true});
    let timer;
    const received = new Promise((resolve,reject)=>{
      timer = setTimeout(()=>reject(new Error("Timed out waiting for candidate")), 45000);
      consumer.on(consumer.events.CRASH, ({payload})=>reject(payload.error));
      consumer.run({autoCommit:false,eachMessage:async({partition,message})=>{
        try {
          const result = await consumeCandidate({pool,partition,message,commitOffsets:async offsets=>{
            if(loseAck) throw new Error("simulated lost acknowledgement");
            await consumer.commitOffsets(offsets);
          }});
          resolve(result);
        } catch(error) {
          if(loseAck && error.message === "simulated lost acknowledgement") resolve({lostAck:true});
          else reject(error);
        }
      }}).catch(reject);
    });
    try { return await received; }
    finally { clearTimeout(timer); await consumer.disconnect(); consumer = null; }
  }
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"001_incident_history.sql"),"utf8"));
    await admin.connect();
    await admin.createTopics({waitForLeaders:true,topics:[{topic:"incidents",numPartitions:1,replicationFactor:1}]});
    await producer.connect();
    const candidate = stages(event).find(s=>s.topic==="incidents").value;
    await producer.send({topic:"incidents",messages:[{key:event.id,value:JSON.stringify(candidate)}]});
    assert.equal((await receive(true)).lostAck,true);
    const replay = await receive(false);
    assert.equal(replay.duplicate,true);
    const rows = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[event.id]);
    assert.equal(Number(rows.rows[0].n),1);
    const snapshot = await pool.query("SELECT status,revision FROM synthetic_incidents WHERE incident_id=$1",[event.id]);
    assert.equal(snapshot.rows[0].status,"detected");
    assert.equal(Number(snapshot.rows[0].revision),1);
  } finally {
    if(consumer) await consumer.disconnect();
    await producer.disconnect();
    await admin.disconnect();
    await pool.end();
  }
});
