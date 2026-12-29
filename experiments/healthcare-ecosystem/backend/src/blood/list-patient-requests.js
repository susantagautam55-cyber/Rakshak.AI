export async function listPatientRequests(pool, personId, limit = 25, before = null) {
  if (typeof personId !== "string" || !personId.trim()) throw new Error("INVALID_PERSON");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("INVALID_LIMIT");
  if (before !== null && (typeof before !== "object" ||
      typeof before.createdAt !== "string" || !Number.isFinite(Date.parse(before.createdAt)) ||
      typeof before.id !== "string" || !before.id.trim())) throw new Error("INVALID_CURSOR");
  const { rows } = await pool.query(
    `SELECT id, hospital_facility_id, receiving_organisation_id, status, version,
            created_at, updated_at, created_at::text AS cursor_created_at
     FROM blood.request
     WHERE patient_person_id = $1
       AND ($2::timestamptz IS NULL OR (created_at, id) < ($2::timestamptz, $3::uuid))
     ORDER BY created_at DESC, id DESC LIMIT $4`,
    [personId, before?.createdAt ?? null, before?.id ?? null, limit + 1]
  );
  const requests = rows.slice(0, limit);
  const last = requests.at(-1);
  return {
    requests,
    next: rows.length > limit ? { createdAt: last.cursor_created_at, id: last.id } : null
  };
}
