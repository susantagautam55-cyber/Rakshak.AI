"use strict";
const { validate, stages } = require("../events");

// Persist the canonical input and all stage messages in one transaction.
// The caller may commit the Kafka input offset only after this resolves.
async function enqueueEvent(pool, input) {
  const event = validate(input);
  const payload = JSON.stringify(event);
  const messages = stages(event);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      "INSERT INTO synthetic_worker_events(event_id,payload) VALUES ($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING event_id",
      [event.id, payload]);
    if (!inserted.rowCount) {
      const existing = await client.query(
        "SELECT payload = $2::jsonb AS matches FROM synthetic_worker_events WHERE event_id=$1",
        [event.id, payload]);
      if (!existing.rows[0]?.matches) throw new Error("Conflicting event ID");
      await client.query("COMMIT");
      return { duplicate: true };
    }
    for (const [index, message] of messages.entries()) {
      await client.query(
        "INSERT INTO synthetic_worker_outbox(event_id,stage_index,topic,payload) VALUES ($1,$2,$3,$4::jsonb)",
        [event.id, index, message.topic, JSON.stringify(message.value)]);
    }
    await client.query("COMMIT");
    return { duplicate: false };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}
module.exports = { enqueueEvent };
