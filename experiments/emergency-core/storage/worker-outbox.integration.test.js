"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { enqueueSyntheticEvent } = require("./worker-outbox");

test("synthetic outbox persists once and rejects conflicting replay", {
  skip: !process.env.TEST_DATABASE_URL, timeout: 60000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const event = {schemaVersion:1,isSimulated:true,id:randomUUID(),deviceId:"test-device",
    timestamp:"2026-01-01T00:00:00.000Z",kind:"impact"};
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"002_worker_outbox.sql"),"utf8"));
    const results = await Promise.all([
      enqueueSyntheticEvent(pool,event), enqueueSyntheticEvent(pool,event)
    ]);
    assert.equal(results.filter(r=>r.duplicate).length,1);
    assert.deepEqual(await enqueueSyntheticEvent(pool,event),{duplicate:true});
    await assert.rejects(enqueueSyntheticEvent(pool,{...event,kind:"sos"}),/Conflicting event ID/);
    const rows = await pool.query(
      "SELECT stage_index,topic,payload FROM synthetic_worker_outbox WHERE event_id=$1 ORDER BY stage_index",[event.id]);
    assert.deepEqual(rows.rows.map(r=>r.topic),["decoded.events","incidents","dispatch.commands","telemetry"]);
    assert.deepEqual(rows.rows.map(r=>r.stage_index),[0,1,2,3]);
    assert.equal(rows.rows[2].payload.automatedDispatch,false);
    await assert.rejects(enqueueSyntheticEvent(pool,{...event,isSimulated:false}),/Invalid synthetic event/);
  } finally { await pool.end(); }
});
