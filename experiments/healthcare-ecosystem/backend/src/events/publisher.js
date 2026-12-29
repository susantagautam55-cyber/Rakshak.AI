export async function publishPending(pool, publish, limit = 50) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error("INVALID_LIMIT");
  const client = await pool.connect();
  let count = 0;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT * FROM outbox.event WHERE published_at IS NULL
       ORDER BY created_at, id LIMIT $1 FOR UPDATE SKIP LOCKED`, [limit]
    );
    for (const event of rows) {
      await publish({
        eventId: event.id,
        eventType: event.event_type,
        schemaVersion: event.schema_version,
        aggregateId: event.aggregate_id,
        aggregateVersion: event.aggregate_version,
        occurredAt: new Date(event.created_at).toISOString(),
        payload: event.payload
      });
      await client.query("UPDATE outbox.event SET published_at = now() WHERE id = $1", [event.id]);
      count++;
    }
    await client.query("COMMIT");
    return count;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
