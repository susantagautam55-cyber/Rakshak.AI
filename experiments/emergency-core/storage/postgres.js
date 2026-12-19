"use strict";
const { applyTransition } = require("../lifecycle");

// Synthetic-only PostgreSQL adapter. Pool is injected (pg-compatible).
// Serialize writers per incident, including the first event.
async function recordIncident(pool, input) {
  const initial = applyTransition(null, { ...input, to: "detected" });
  const command = initial.history[0].command;
  // Validate the actual command independently of its current state.
  const actual = { ...command, to: input.to };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [actual.incidentId]);
    const rows = await client.query(
      "SELECT command FROM synthetic_incident_history WHERE incident_id=$1 ORDER BY revision",
      [actual.incidentId]);
    let state = null;
    for (const row of rows.rows) state = applyTransition(state, row.command);
    const next = applyTransition(state, actual);
    if (next === state) {
      await client.query("COMMIT");
      return { duplicate: true, state };
    }
    const entry = next.history[next.history.length - 1];
    const revision = next.history.length;
    await client.query(
      `INSERT INTO synthetic_incidents
       (incident_id,status,rule_version,last_event_id,updated_at,revision,is_simulated)
       VALUES ($1,$2,$3,$4,$5,$6,true)
       ON CONFLICT (incident_id) DO UPDATE SET status=EXCLUDED.status,
       rule_version=EXCLUDED.rule_version,last_event_id=EXCLUDED.last_event_id,
       updated_at=EXCLUDED.updated_at,revision=EXCLUDED.revision`,
      [next.incidentId,next.status,next.ruleVersion,entry.eventId,next.timestamp,revision]);
    await client.query(
      `INSERT INTO synthetic_incident_history
       (incident_id,event_id,revision,from_status,to_status,occurred_at,actor,reason,rule_version,command,is_simulated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,true)`,
      [next.incidentId,entry.eventId,revision,entry.from,entry.to,entry.timestamp,
       entry.actor,entry.reason,entry.ruleVersion,JSON.stringify(entry.command)]);
    await client.query("COMMIT");
    return { duplicate: false, state: next };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}
module.exports = { recordIncident };
