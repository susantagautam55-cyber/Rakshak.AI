"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { recordIncident } = require("./postgres");

test("PostgreSQL synthetic history, replay and concurrent writers", {
  skip: !process.env.TEST_DATABASE_URL
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const command = (eventId, to) => ({isSimulated:true, incidentId:"integration-demo",
    eventId,to,timestamp:"2026-01-01T00:00:00Z",actor:"simulator",reason:"test"});
  try {
    // Use a disposable database only. The migration creates tables.
    await pool.query(fs.readFileSync(path.join(__dirname,"001_incident_history.sql"),"utf8"));
    await recordIncident(pool, command("e1","detected"));
    const results = await Promise.all([
      recordIncident(pool, command("e2","under_review")),
      recordIncident(pool, command("e2","under_review"))
    ]);
    assert.equal(results.filter(x => x.duplicate).length, 1);
    await assert.rejects(recordIncident(pool, {...command("e2","under_review"),reason:"different"}), /Conflicting/);
    await recordIncident(pool, command("e3","confirmed"));
    await recordIncident(pool, command("e4","resolved"));
    const replay = await recordIncident(pool, command("e1","detected"));
    assert.equal(replay.state.status,"resolved");
    const snapshot = await pool.query("SELECT status,revision FROM synthetic_incidents WHERE incident_id=$1",["integration-demo"]);
    assert.equal(snapshot.rows[0].status,"resolved");
    assert.equal(Number(snapshot.rows[0].revision),4);
    const history = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",["integration-demo"]);
    assert.equal(Number(history.rows[0].n),4);
  } finally { await pool.end(); }
});
