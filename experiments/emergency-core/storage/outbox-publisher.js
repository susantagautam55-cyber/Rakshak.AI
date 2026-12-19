"use strict";

async function publishNext(pool, producer) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT o.event_id,o.stage_index,o.topic,o.payload
       FROM synthetic_worker_outbox o
       WHERE o.published_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM synthetic_worker_outbox earlier
           WHERE earlier.event_id=o.event_id
             AND earlier.stage_index<o.stage_index AND earlier.published_at IS NULL
         )
       ORDER BY o.event_id,o.stage_index
       LIMIT 1 FOR UPDATE OF o SKIP LOCKED`);
    if (!result.rowCount) {
      await client.query("COMMIT");
      return null;
    }
    const row = result.rows[0];
    await producer.send({topic:row.topic,acks:-1,messages:[
      {key:row.event_id,value:JSON.stringify(row.payload)}
    ]});
    await client.query(
      "UPDATE synthetic_worker_outbox SET published_at=now() WHERE event_id=$1 AND stage_index=$2",
      [row.event_id,row.stage_index]);
    await client.query("COMMIT");
    return {eventId:row.event_id,stageIndex:row.stage_index,topic:row.topic};
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    throw error;
  } finally {
    client.release();
  }
}
module.exports = { publishNext };
