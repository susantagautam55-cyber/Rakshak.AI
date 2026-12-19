"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { enqueueEvent } = require("./worker-outbox");
const { stages } = require("../events");

test("durable synthetic ledger handles replay, conflict and concurrent enqueue", {
  skip: !process.env.TEST_DATABASE_URL, timeout: 30000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const event = {schemaVersion:1,isSimulated:true,id:"outbox-demo",deviceId:"demo-device",
    timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"002_worker_outbox.sql"),"utf8"));
    const results = await Promise.all([enqueueEvent(pool,event),enqueueEvent(pool,event)]);
    assert.deepEqual(results.map(r=>r.duplicate).sort(),[false,true]);
    assert.equal((await enqueueEvent(pool,event)).duplicate,true);
    await assert.rejects(enqueueEvent(pool,{...event,kind:"sos"}),/Conflicting event ID/);
    const rows = await pool.query("SELECT stage_index,topic,payload,published_at FROM synthetic_worker_outbox WHERE event_id=$1 ORDER BY stage_index",[event.id]);
    assert.equal(rows.rowCount,4);
    assert.deepEqual(rows.rows.map(r=>({topic:r.topic,value:r.payload})),stages(event));
    assert.ok(rows.rows.every(r=>r.published_at===null));
    const count = await pool.query("SELECT count(*) AS n FROM synthetic_worker_events WHERE event_id=$1",[event.id]);
    assert.equal(Number(count.rows[0].n),1);
  } finally { await pool.end(); }
});
