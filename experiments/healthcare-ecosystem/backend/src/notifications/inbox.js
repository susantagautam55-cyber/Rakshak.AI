export async function listInbox(pool, personId, limit = 25) {
  if (typeof personId !== "string" || !personId.trim()) throw new Error("INVALID_PERSON");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("INVALID_LIMIT");
  const { rows } = await pool.query(
    `SELECT a.id, a.request_id, a.purpose, a.channel, a.attempted_at, r.read_at
     FROM integration.notification_attempt a
     LEFT JOIN integration.notification_read r ON r.attempt_id = a.id
     WHERE a.recipient_person_id = $1 AND a.status = 'sent' AND a.channel = 'in_app'
     ORDER BY a.attempted_at DESC, a.id DESC LIMIT $2`,
    [personId, limit]
  );
  return rows;
}
