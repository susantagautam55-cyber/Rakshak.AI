"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { recordIncident } = require("./postgres");

function fixture() {
  const history = [];
  let snapshot = null;
  let fail = false;
  let releases = 0;
  const pool = { async connect() {
    let pending, saved;
    return {
      async query(sql, args = []) {
        if (sql === "BEGIN") { pending = history.slice(); saved = snapshot; }
        else if (sql.startsWith("SELECT pg_advisory")) {}
        else if (sql.startsWith("SELECT command")) return { rows: pending.map(command => ({command})) };
        else if (sql.startsWith("INSERT INTO synthetic_incidents")) saved = args;
        else if (sql.startsWith("INSERT INTO synthetic_incident_history")) {
          if (fail) throw new Error("simulated failure");
          pending.push(JSON.parse(args[9]));
        } else if (sql === "COMMIT") { history.splice(0, history.length, ...pending); snapshot = saved; }
        else if (sql !== "ROLLBACK") throw new Error("Unexpected SQL");
        return { rows: [] };
      },
      release() { releases++; }
    };
  }};
  return { pool, history, get snapshot() { return snapshot; }, get releases() { return releases; },
    fail(value) { fail = value; } };
}
const command = (eventId, to) => ({isSimulated:true,incidentId:"demo1",eventId,to,
  timestamp:"2026-01-01T00:00:00Z",actor:"simulator",reason:"test"});

test("records, replays and deduplicates synthetic transitions", async () => {
  const f = fixture();
  await recordIncident(f.pool, command("e1","detected"));
  await recordIncident(f.pool, command("e2","under_review"));
  const result = await recordIncident(f.pool, command("e1","detected"));
  assert.equal(result.duplicate, true);
  assert.equal(result.state.status, "under_review");
  assert.equal(f.history.length, 2);
  assert.equal(f.snapshot[5], 2);
  await assert.rejects(recordIncident(f.pool, {...command("e1","detected"),reason:"different"}), /Conflicting/);
  assert.equal(f.history.length, 2);
  assert.equal(f.releases, 4);
});

test("rolls back when history insert fails", async () => {
  const f = fixture();
  f.fail(true);
  await assert.rejects(recordIncident(f.pool, command("e1","detected")), /simulated failure/);
  assert.equal(f.history.length, 0);
  assert.equal(f.snapshot, null);
  assert.equal(f.releases, 1);
  f.fail(false);
  await recordIncident(f.pool, command("e1","detected"));
  assert.equal(f.history.length, 1);
});

test("rejects invalid transitions without persisting", async () => {
  const f = fixture();
  await assert.rejects(recordIncident(f.pool, command("e1","confirmed")), /Invalid transition/);
  assert.equal(f.history.length, 0);
  assert.equal(f.snapshot, null);
});

test("validates malformed commands before acquiring a database connection", async () => {
  let connections = 0;
  const pool = { async connect() { connections++; throw new Error("Unexpected connection"); } };
  await assert.rejects(recordIncident(pool, {...command("bad event id","detected")}), /Invalid command/);
  await assert.rejects(recordIncident(pool, {...command("e1","detected"), unexpected: true}), /Invalid command/);
  assert.equal(connections, 0);
});
