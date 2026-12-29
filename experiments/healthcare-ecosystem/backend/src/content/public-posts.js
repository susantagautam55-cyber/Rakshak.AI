export async function listPublicPosts(pool, kind, limit = 20) {
  if (!["news", "notice"].includes(kind)) throw new Error("INVALID_POST_KIND");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("INVALID_LIMIT");
  const { rows } = await pool.query(
    `SELECT id, kind, title, body, published_at, ends_at
     FROM content.public_post
     WHERE kind = $1 AND state = 'published' AND published_at <= now()
       AND (ends_at IS NULL OR ends_at > now())
     ORDER BY published_at DESC, id DESC LIMIT $2`,
    [kind, limit]
  );
  return rows;
}

export async function getPublicPost(pool, kind, id) {
  if (!["news", "notice"].includes(kind)) throw new Error("INVALID_POST_KIND");
  if (typeof id !== "string" || !id.trim()) throw new Error("INVALID_POST_ID");
  const { rows } = await pool.query(
    `SELECT id, kind, title, body, published_at, ends_at
     FROM content.public_post
     WHERE kind = $1 AND id = $2 AND state = 'published'
       AND published_at <= now() AND (ends_at IS NULL OR ends_at > now())`,
    [kind, id]
  );
  return rows[0] ?? null;
}
