"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { candidateCommand, consumeCandidate } = require("./candidate-consumer");
const candidate = {schemaVersion:1,isSimulated:true,id:"event1",deviceId:"demo-device",
  timestamp:"2026-01-01T00:00:00Z",kind:"impact",stage:"incident_candidate",status:"manual_review"};
test("maps only synthetic candidates to detected incidents", () => {
  assert.equal(candidateCommand(candidate).incidentId,"event1");
  assert.equal(candidateCommand(candidate).to,"detected");
  assert.throws(()=>candidateCommand({...candidate,isSimulated:false}));
  assert.throws(()=>candidateCommand({...candidate,status:"confirmed"}));
  assert.throws(()=>candidateCommand({...candidate,extra:true}));
});
test("database failure does not acknowledge Kafka input", async () => {
  let committed = false;
  const pool = {async connect(){throw new Error("database unavailable");}};
  await assert.rejects(consumeCandidate({pool,partition:0,message:{offset:"7",value:Buffer.from(JSON.stringify(candidate))},
    commitOffsets:async()=>{committed=true;}}), /database unavailable/);
  assert.equal(committed,false);
});
