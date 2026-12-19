"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

test("durable raw worker persists a broker event before acknowledging", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 120000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const kafka = new Kafka({clientId:"synthetic-runtime-test",brokers:process.env.TEST_KAFKA_BROKERS.split(",")});
  const admin = kafka.admin();
  const producer = kafka.producer();
  const event = {schemaVersion:1,isSimulated:true,id:"runtime-"+randomUUID(),deviceId:"demo-device",
    timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
  let child, done, output = "";
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"002_worker_outbox.sql"),"utf8"));
    await admin.connect();
    await admin.createTopics({waitForLeaders:true,topics:[{topic:"raw.incoming",numPartitions:1,replicationFactor:1}]});
    await producer.connect();
    await producer.send({topic:"raw.incoming",messages:[{key:event.id,value:JSON.stringify(event)}]});
    child = spawn(process.execPath,[path.join(__dirname,"durable-raw-worker.js")],{
      env:{...process.env,SYNTHETIC_DATABASE_URL:process.env.TEST_DATABASE_URL,KAFKA_BROKERS:process.env.TEST_KAFKA_BROKERS},
      stdio:["ignore","pipe","pipe"]
    });
    child.stdout.on("data",d=>{output+=d;});
    child.stderr.on("data",d=>{output+=d;});
    done = new Promise((resolve,reject)=>{child.once("error",reject);child.once("exit",resolve);});
    const deadline = Date.now()+75000;
    let acknowledged = false;
    while(Date.now()<deadline) {
      if(child.exitCode!==null || child.signalCode!==null) throw new Error("Worker exited: "+output);
      const rows = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1",[event.id]);
      if(Number(rows.rows[0].n)===4) {
        const offsets = await admin.fetchOffsets({groupId:"rakshak-synthetic-durable-raw-v1",topics:["raw.incoming"]});
        const latest = await admin.fetchTopicOffsets("raw.incoming");
        acknowledged = BigInt(offsets[0].partitions[0].offset)>=BigInt(latest[0].offset);
        if(acknowledged) break;
      }
      await delay(250);
    }
    assert.ok(acknowledged,"Worker did not persist and acknowledge: "+output);
  } finally {
    if(child && child.exitCode===null && child.signalCode===null) child.kill("SIGTERM");
    if(done) {
      const stopped = await Promise.race([done.then(()=>true),delay(3000).then(()=>false)]);
      if(!stopped) {child.kill("SIGKILL"); await done;}
    }
    await producer.disconnect();
    await admin.disconnect();
    await pool.end();
  }
});
