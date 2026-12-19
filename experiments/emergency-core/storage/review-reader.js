"use strict";

async function listReviews(pool, { status = "pending", limit = 50 } = {}) {
  if (!["pending", "approved", "rejected"].includes(status)) throw new Error("Invalid status");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("Invalid limit");
  const result = await pool.query(
    `SELECT id,source_topic,source_partition,source_offset,classification,status,created_at
     FROM synthetic_review_items WHERE status=$1 ORDER BY id LIMIT $2`,
    [status, limit]);
  return result.rows;
}

async function getReview(pool, id) {
  if (typeof id !== "string" || !/^[1-9][0-9]*$/.test(id)) throw new Error("Invalid id");
  const result = await pool.query(
    `SELECT i.id,i.source_topic,i.source_partition,i.source_offset,i.payload,
      i.classification,i.status,i.created_at,d.reviewer,d.decision,d.reason,d.decided_at
     FROM synthetic_review_items i LEFT JOIN synthetic_review_decisions d ON d.item_id=i.id
     WHERE i.id=$1`, [id]);
  return result.rows[0] || null;
}

module.exports = { listReviews, getReview };
