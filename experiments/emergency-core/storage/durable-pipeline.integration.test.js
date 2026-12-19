"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { setTimeout:delay } = require("node:timers/promises");
const path = require("node:path");

test("durable worker and outbox publish synthetic stages to broker", {
  skip: !process.env.TEST_DATABASE_URL || !process.env.TEST_KAFKA_BROKERS,
  timeout: 120000
}, async () => {
  const { Pool } = require("pg");
  const { Kafka } = require("kafkajs");
  const { stages } = require("../events");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const kafka = new Kafka({clientId:"synthetic-pipeline-test",brokers:process.env.TEST_KAFKA_BROKERS.split(",")});
  const producer = kafka.producer();
  const consumer = kafka.consumer({groupId:"synthetic-output-test-"+randomUUID()});
  const admin = kafka.admin();
  const event = {schemaVersion:1,isSimulated:true,id:"pipeline-"+randomUUID(),deviceId:"demo-device",
    timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
  const expected = stages(event);
  const received = new Map();
  const children = [];
  function start(file) {
    const child = spawn(process.execPath,[path.join(__dirname,file)],{
      env:{...process.env,SYNTHETIC_DATABASE_URL:process.env.TEST_DATABASE_URL,KAFKA_BROKERS:process.env.TEST_KAFKA_BROKERS},
      stdio:["ignore","pipe","pipe"]
    });
    let output = "";
    child.stdout.on("data",d=>{output+=d;});
    child.stderr.on("data",d=>{output+=d;});
    const done = new Promise((resolve,reject)=>{child.once("error",reject);child.once("exit",resolve);});
    children.push({child,done,output:()=>output});
  }
  try {
    await pool.query("SELECT 1 FROM synthetic_worker_outbox LIMIT 1");
    await admin.connect();
    await admin.createTopics({waitForLeaders:true,topics:["raw.incoming",...expected.map(s=>s.topic)].map(topic=>({topic,numPartitions:1,replicationFactor:1}))});
    await consumer.connect();
    await consumer.subscribe({topics:expected.map(s=>s.topic),fromBeginning:true});
    await consumer.run({eachMessage:async({topic,message})=>{
      if (!message.value) return;
      const value = JSON.parse(message.value.toString());
      if(value.id===event.id) received.set(topic,value);
    }});
    start("durable-raw-worker.js");
    start("durable-outbox-worker.js");
    start("consumer.js");
    await producer.connect();
    await producer.send({topic:"raw.incoming",messages:[{key:event.id,value:JSON.stringify(event)}]});
    const deadline = Date.now()+75000;
    let rows = [];
    let stored = false;
    while(Date.now()<deadline) {
      for(const p of children) if(p.child.exitCode!==null || p.child.signalCode!==null) throw new Error("Worker exited: "+p.output());
      const result = await pool.query("SELECT stage_index,topic,payload,published_at FROM synthetic_worker_outbox WHERE event_id=$1 ORDER BY stage_index",[event.id]);
      rows=result.rows;
      const snapshot = await pool.query("SELECT status,revision,is_simulated FROM synthetic_incidents WHERE incident_id=$1",[event.id]);
      stored = snapshot.rows.length === 1;
      if(rows.length===4 && rows.every(r=>r.published_at) && received.size===4 && stored) break;
      await delay(250);
    }
    assert.equal(rows.length,4);
    assert.ok(rows.every(r=>r.published_at),"Outbox publication incomplete");
    assert.equal(received.size,4,"Missing broker output");
    assert.ok(stored,"Incident snapshot missing");
    const snapshot = await pool.query("SELECT status,revision,is_simulated FROM synthetic_incidents WHERE incident_id=$1",[event.id]);
    assert.equal(snapshot.rows[0].status,"detected");
    assert.equal(Number(snapshot.rows[0].revision),1);
    assert.equal(snapshot.rows[0].is_simulated,true);
    const history = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[event.id]);
    assert.equal(Number(history.rows[0].n),1);
    const { consumeRaw } = require("./durable-worker-consumer");
    const { consumeCandidate } = require("./candidate-consumer");
    const rawReplay = await consumeRaw({pool,partition:0,
      message:{offset:"0",value:Buffer.from(JSON.stringify(event))},
      commitOffsets:async()=>{}});
    assert.equal(rawReplay.duplicate,true);
    const candidate = expected.find(stage=>stage.topic==="incidents");
    const replay = await consumeCandidate({pool,partition:0,
      message:{offset:"0",value:Buffer.from(JSON.stringify(candidate.value))},
      commitOffsets:async()=>{}});
    assert.equal(replay.duplicate,true);
    const replayHistory = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[event.id]);
    assert.equal(Number(replayHistory.rows[0].n),1);
    const replayOutbox = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1",[event.id]);
    assert.equal(Number(replayOutbox.rows[0].n),4);
    const duplicateSend = await producer.send({topic:"incidents",messages:[{key:event.id,value:JSON.stringify(candidate.value)}]});
    const duplicateOffset = BigInt(duplicateSend[0].baseOffset);
    const duplicateDeadline = Date.now()+30000;
    let duplicateAcknowledged = false;
    while(Date.now()<duplicateDeadline) {
      const offsets = await admin.fetchOffsets({groupId:"rakshak-synthetic-storage-v1",topics:["incidents"]});
      const partition = offsets[0].partitions.find(p=>p.partition===0);
      if(partition && BigInt(partition.offset)>duplicateOffset) { duplicateAcknowledged=true; break; }
      await delay(250);
    }
    assert.ok(duplicateAcknowledged,"Broker duplicate was not acknowledged");
    const brokerHistory = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[event.id]);
    assert.equal(Number(brokerHistory.rows[0].n),1);
    const brokerSnapshot = await pool.query("SELECT revision FROM synthetic_incidents WHERE incident_id=$1",[event.id]);
    assert.equal(Number(brokerSnapshot.rows[0].revision),1);
    const publisher = children[1];
    publisher.child.kill("SIGTERM");
    await publisher.done;
    const { enqueueEvent } = require("./worker-outbox");
    const recoveryEvent = {...event,id:"recovery-"+randomUUID()};
    const queued = await enqueueEvent(pool,recoveryEvent);
    assert.equal(queued.duplicate,false);
    const pending = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1 AND published_at IS NULL",[recoveryEvent.id]);
    assert.equal(Number(pending.rows[0].n),4);
    start("durable-outbox-worker.js");
    const recoveryDeadline = Date.now()+45000;
    let recovered = false;
    while(Date.now()<recoveryDeadline) {
      const result = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1 AND published_at IS NOT NULL",[recoveryEvent.id]);
      const incident = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[recoveryEvent.id]);
      if(Number(result.rows[0].n)===4 && Number(incident.rows[0].n)===1) { recovered=true; break; }
      await delay(250);
    }
    assert.ok(recovered,"Restarted publisher did not recover pending synthetic events");
    const restarted = children[children.length-1];
    restarted.child.kill("SIGKILL");
    await restarted.done;
    assert.equal(restarted.child.signalCode,"SIGKILL");
    const abruptEvent = {...event,id:"abrupt-"+randomUUID()};
    const abruptQueued = await enqueueEvent(pool,abruptEvent);
    assert.equal(abruptQueued.duplicate,false);
    const abruptPending = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1 AND published_at IS NULL",[abruptEvent.id]);
    assert.equal(Number(abruptPending.rows[0].n),4);
    start("durable-outbox-worker.js");
    const abruptDeadline = Date.now()+45000;
    let abruptRecovered = false;
    while(Date.now()<abruptDeadline) {
      const result = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1 AND published_at IS NOT NULL",[abruptEvent.id]);
      const incident = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[abruptEvent.id]);
      if(Number(result.rows[0].n)===4 && Number(incident.rows[0].n)===1) { abruptRecovered=true; break; }
      await delay(250);
    }
    assert.ok(abruptRecovered,"Publisher did not recover after abrupt termination");
    for(const [i,stage] of expected.entries()) {
      assert.equal(rows[i].topic,stage.topic);
      assert.deepEqual(rows[i].payload,stage.value);
      assert.deepEqual(received.get(stage.topic),stage.value);
    }
  } finally {
    for(const p of children) if(p.child.exitCode===null && p.child.signalCode===null) p.child.kill("SIGTERM");
    await Promise.all(children.map(async p=>{
      const stopped=await Promise.race([p.done.then(()=>true),delay(3000).then(()=>false)]);
      if(!stopped) {p.child.kill("SIGKILL");await p.done;}
    }));
    await producer.disconnect();
    await consumer.disconnect();
    await admin.disconnect();
    await pool.end();
  }
});
