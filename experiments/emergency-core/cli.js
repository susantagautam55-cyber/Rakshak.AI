"use strict";
const { Kafka } = require("kafkajs");
const { randomUUID } = require("node:crypto");
const { TOPICS, validate, stages } = require("./events");
const { EventLedger } = require("./dedup");
const kafka = new Kafka({clientId:"rakshak-emergency-demo", brokers:(process.env.KAFKA_BROKERS || "localhost:9092").split(",")});
async function main() {
  const mode = process.argv[2];
  if (mode === "init") {
    const admin = kafka.admin(); await admin.connect();
    try { await admin.createTopics({waitForLeaders:true, topics:TOPICS.map(topic=>({topic,numPartitions:1,replicationFactor:1}))}); }
    finally { await admin.disconnect(); }
  } else if (mode === "demo") {
    const producer = kafka.producer(); await producer.connect();
    try {
      const e=validate({schemaVersion:1,isSimulated:true,id:randomUUID(),deviceId:"demo-device",timestamp:new Date().toISOString(),kind:"impact"});
      await producer.send({topic:TOPICS[0],messages:[{key:e.id,value:JSON.stringify(e)}]});
      console.log("Published synthetic event",e.id);
    } finally { await producer.disconnect(); }
  } else if (mode === "worker") {
    const consumer=kafka.consumer({groupId:"rakshak-synthetic-core-v1"});
    const producer=kafka.producer();
    await producer.connect(); await consumer.connect();
    await consumer.subscribe({topic:TOPICS[0],fromBeginning:true});
    const ledger = new EventLedger();
    let stopping=false;
    async function stop() { if(stopping)return; stopping=true; await consumer.disconnect(); await producer.disconnect(); }
    process.once("SIGINT",()=>stop().catch(console.error));
    process.once("SIGTERM",()=>stop().catch(console.error));
    await consumer.run({autoCommit:false,eachMessage:async({partition,message})=>{
      // Fail closed: malformed events stop processing; do not commit or silently discard.
      const e=validate(JSON.parse(message.value.toString()));
      if (ledger.has(e)) {
        await consumer.commitOffsets([{topic:TOPICS[0],partition,offset:(BigInt(message.offset)+1n).toString()}]);
        return;
      }
      if (ledger.events.size >= ledger.limit) throw new Error("Event ledger full");
      for(const s of stages(e)) {
        await producer.send({topic:s.topic,messages:[{key:e.id,value:JSON.stringify(s.value)}]});
      }
      ledger.record(e);
      await consumer.commitOffsets([{topic:TOPICS[0],partition,offset:(BigInt(message.offset)+1n).toString()}]);
      console.log("Simulated pipeline complete",e.id);
    }});
  } else throw new Error("Use init, worker, or demo");
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
