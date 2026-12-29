import { randomUUID } from "node:crypto";

export async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.release();
  }
}

export async function appendEvent(client, request, type, payload) {
  const eventId = randomUUID();
  await client.query(
    `INSERT INTO outbox.event
      (id, aggregate_id, aggregate_version, event_type, schema_version, payload)
      VALUES ($1, $2, $3, $4, 1, $5::jsonb)`,
    [eventId, request.id, request.version, type, JSON.stringify(payload)]
  );
  return eventId;
}
