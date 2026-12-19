"use strict";

function nonempty(value, name) {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid " + name);
  return value;
}

async function enqueueReview(pool, input) {
  const topic = nonempty(input.topic, "topic");
  const classification = nonempty(input.classification, "classification");
  const payload = input.payload;
  if (typeof payload !== "string") throw new Error("Invalid payload");
  const { partition, offset } = input;
  if (!Number.isSafeInteger(partition) || partition < 0 || partition > 2147483647 ||
      typeof offset !== "string" || !/^(0|[1-9][0-9]*)$/.test(offset)) {
    throw new Error("Invalid source position");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO synthetic_review_items
       (source_topic,source_partition,source_offset,payload,classification)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
      [topic, partition, offset, payload, classification]);
    let id = inserted.rows[0]?.id;
    if (!id) {
      const existing = await client.query(
        `SELECT id,payload,classification FROM synthetic_review_items
         WHERE source_topic=$1 AND source_partition=$2 AND source_offset=$3`,
        [topic, partition, offset]);
      const row = existing.rows[0];
      if (!row || row.payload !== payload || row.classification !== classification)
        throw new Error("Conflicting review source");
      id = row.id;
    }
    await client.query("COMMIT");
    return { id, duplicate: !inserted.rowCount };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    throw error;
  } finally { client.release(); }
}

async function decideReview(pool, input) {
  const id = nonempty(input.id, "id");
  if (!/^[1-9][0-9]*$/.test(id)) throw new Error("Invalid id");
  const reviewer = nonempty(input.reviewer, "reviewer");
  const reason = nonempty(input.reason, "reason");
  const decision = input.decision;
  if (!["approved", "rejected"].includes(decision)) throw new Error("Invalid decision");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const item = await client.query("SELECT status FROM synthetic_review_items WHERE id=$1 FOR UPDATE", [id]);
    if (!item.rows[0]) throw new Error("Review not found");
    if (item.rows[0].status !== "pending") throw new Error("Review already decided");
    await client.query(
      "INSERT INTO synthetic_review_decisions(item_id,reviewer,decision,reason) VALUES ($1,$2,$3,$4)",
      [id, reviewer, decision, reason]);
    await client.query("UPDATE synthetic_review_items SET status=$2 WHERE id=$1", [id, decision]);
    await client.query("COMMIT");
    return { id, decision };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    throw error;
  } finally { client.release(); }
}
module.exports = { enqueueReview, decideReview };
