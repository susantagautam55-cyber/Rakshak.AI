export async function requestHistory(pool, requestId) {
  if (typeof requestId !== "string" || !requestId.trim()) throw new Error("INVALID_REQUEST");
  const { rows } = await pool.query(
    `SELECT sequence, previous_status, next_status, occurred_at
     FROM blood.transition WHERE request_id = $1 ORDER BY sequence ASC`,
    [requestId]
  );
  return rows;
}
