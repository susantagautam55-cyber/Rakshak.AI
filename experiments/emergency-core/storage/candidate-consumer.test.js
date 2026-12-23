"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { candidateCommand, consumeCandidate } = require("./candidate-consumer");
const { MAX_PAYLOAD_BYTES } = require("./review-validation");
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

test("invalid candidate messages do not access storage or acknowledge offsets", async () => {
  let accessed = false;
  let acknowledged = false;
  const pool = { async connect() { accessed = true; throw new Error("Unexpected storage access"); } };
  for (const value of ["not-json", JSON.stringify({ ...candidate, isSimulated: false }),
    JSON.stringify({ ...candidate, status: "confirmed" })]) {
    await assert.rejects(consumeCandidate({
      pool, partition: 0, message: { offset: "7", value: Buffer.from(value) },
      commitOffsets: async () => { acknowledged = true; }
    }));
  }
  assert.equal(accessed, false);
  assert.equal(acknowledged, false);
});

test("missing candidate payload does not acknowledge the input", async () => {
  let acknowledged = false;
  await assert.rejects(consumeCandidate({
    pool: {}, partition: 0, message: { offset: "7", value: null },
    commitOffsets: async () => { acknowledged = true; }
  }), /Invalid candidate message/);
  assert.equal(acknowledged, false);
});

test("redelivery after offset commit failure does not insert a second incident", async () => {
  const history = [];
  let pending = null;
  let inserts = 0;
  let releases = 0;
  const pool = {
    async connect() {
      return {
        async query(sql, args) {
          if (sql === "BEGIN") pending = null;
          else if (sql.startsWith("SELECT command")) return { rows: history.map(command => ({ command })) };
          else if (sql.includes("INSERT INTO synthetic_incident_history")) pending = JSON.parse(args[9]);
          else if (sql === "COMMIT" && pending) { history.push(pending); inserts++; pending = null; }
          else if (sql === "ROLLBACK") pending = null;
          return { rows: [] };
        },
        release() { releases++; }
      };
    }
  };
  const message = { offset: "7", value: Buffer.from(JSON.stringify(candidate)) };
  await assert.rejects(consumeCandidate({
    pool, message, partition: 0,
    commitOffsets: async () => { throw new Error("offset commit failed"); }
  }), /offset commit failed/);
  let offsets;
  const result = await consumeCandidate({
    pool, message, partition: 0, commitOffsets: async value => { offsets = value; }
  });
  assert.equal(result.duplicate, true);
  assert.equal(inserts, 1);
  assert.equal(history.length, 1);
  assert.equal(releases, 2);
  assert.deepEqual(offsets, [{ topic: "incidents", partition: 0, offset: "8" }]);
});

test("invalid Kafka source positions fail before storage access", async () => {
  let accessed = false;
  let acknowledged = false;
  const pool = { async connect() { accessed = true; throw new Error("Unexpected storage access"); } };
  const commitOffsets = async () => { acknowledged = true; };
  const invalid = [
    { message: { offset: "not-an-offset", value: Buffer.from(JSON.stringify(candidate)) }, partition: 0 },
    { message: { offset: "-1", value: Buffer.from(JSON.stringify(candidate)) }, partition: 0 },
    { message: { offset: "7", value: Buffer.from(JSON.stringify(candidate)) }, partition: -1 },
    { message: { offset: "7", value: Buffer.from(JSON.stringify(candidate)) }, partition: 1.5 }
  ];
  for (const input of invalid) {
    await assert.rejects(consumeCandidate({ ...input, pool, commitOffsets }));
  }
  await assert.rejects(consumeCandidate({
    pool, partition: 0,
    message: { offset: "7", value: Buffer.from(JSON.stringify(candidate)) }
  }), /Missing offset acknowledgement handler/);
  assert.equal(accessed, false);
  assert.equal(acknowledged, false);
});

test("oversized, invalid UTF-8, non-Buffer and out-of-range metadata fail before storage", async () => {
  let accessed = false;
  let acknowledged = false;
  const pool = { async connect() { accessed = true; throw new Error("Unexpected storage access"); } };
  const commitOffsets = async () => { acknowledged = true; };
  const valid = Buffer.from(JSON.stringify(candidate));
  const invalid = [
    { message: { offset: "0", value: Buffer.alloc(MAX_PAYLOAD_BYTES + 1) }, partition: 0 },
    { message: { offset: "0", value: Buffer.from([0xc3, 0x28]) }, partition: 0 },
    { message: { offset: "0", value: JSON.stringify(candidate) }, partition: 0 },
    { message: { offset: "9223372036854775808", value: valid }, partition: 0 },
    { message: { offset: "01", value: valid }, partition: 0 },
    { message: { offset: "0", value: valid }, partition: 2147483648 }
  ];
  for (const input of invalid) {
    await assert.rejects(consumeCandidate({ ...input, pool, commitOffsets }));
  }
  assert.equal(accessed, false);
  assert.equal(acknowledged, false);
});
