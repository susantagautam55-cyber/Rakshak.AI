"use strict";
const { validate, stages } = require("../events");

// Persist the canonical input and all stage messages atomically. The caller
// must commit the Kafka input offset only after this transaction succeeds.
// No publisher or live dispatch is implemented here.
async function enqueueSyntheticEvent(pool, input) {
  const event = validate(input);
  const messages = stages(event);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      "INSERT INTO synthetic_worker_events (event_id,payload) VALUES ($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING event_id",
      [event.id, JSON.stringify(event)]);
    if (!inserted.rowCount) {
      const existing = await client.query(
        "SELECT payload = $2::jsonb AS matches FROM synthetic_worker_events WHERE event_id=$1",
        [event.id, JSON.stringify(event)]);
      if (!existing.rows[0]?.matches) throw new Error("Conflicting event ID");
      await client.query("COMMIT");
      return { duplicate: true };
    }
    for (const [index, message] of messages.entries()) {
      await client.query(
        "INSERT INTO synthetic_worker_outbox (event_id,stage_index,topic,payload) VALUES ($1,$2,$3,$4::jsonb)",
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
module.exports = { enqueueSyntheticEvent };
