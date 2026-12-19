"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { consumeRaw } = require("./durable-worker-consumer");

test("durable synthetic consumer commits only after enqueue and tolerates redelivery", {
  skip: !process.env.TEST_DATABASE_URL, timeout: 30000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const event = {schemaVersion:1,isSimulated:true,id:"consumer-demo",deviceId:"demo-device",
    timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
  const message = {value:Buffer.from(JSON.stringify(event)),offset:"41"};
  let commits = 0;
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"002_worker_outbox.sql"),"utf8"));
    const args = {pool,partition:0,message};
    await assert.rejects(consumeRaw({...args,commitOffsets:async()=>{throw new Error("lost offset acknowledgement");}}),/lost offset/);
    const result = await consumeRaw({...args,commitOffsets:async offsets=>{
      assert.deepEqual(offsets,[{topic:"raw.incoming",partition:0,offset:"42"}]); commits++;
    }});
    assert.equal(result.duplicate,true);
    assert.equal(commits,1);
    const rows = await pool.query("SELECT count(*) AS n FROM synthetic_worker_outbox WHERE event_id=$1",[event.id]);
    assert.equal(Number(rows.rows[0].n),4);
    await assert.rejects(consumeRaw({...args,message:{...message,value:Buffer.from("{}")},commitOffsets:async()=>{commits++;}}),/Invalid synthetic event/);
    assert.equal(commits,1);
  } finally { await pool.end(); }
});
