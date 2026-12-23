"use strict";

const {
  validateReviewId,
  validateSourcePosition,
  validatePayload,
  validateTopic,
  validateClassification,
  validateReviewer,
  validateReason
} = require("./review-validation");

async function enqueueReview(pool, input) {
  const topic = validateTopic(input.topic);
  const classification = validateClassification(input.classification);
  const payload = validatePayload(input.payload);
  const { partition, offset } = validateSourcePosition(input.partition, input.offset);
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
  const id = validateReviewId(input.id);
  const reviewer = validateReviewer(input.reviewer);
  const reason = validateReason(input.reason);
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
