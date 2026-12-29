export async function listFacilityRequests(pool, facilityId, limit = 25, before = null) {
  if (typeof facilityId !== "string" || !facilityId.trim()) {
    throw new Error("INVALID_FACILITY");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("INVALID_LIMIT");
  if (before !== null && (typeof before !== "object" ||
      typeof before.createdAt !== "string" || !Number.isFinite(Date.parse(before.createdAt)) ||
      typeof before.id !== "string" || !before.id.trim())) {
    throw new Error("INVALID_CURSOR");
  }
  const result = await pool.query(
    `SELECT r.id, r.hospital_facility_id, f.name AS hospital_facility_name,
            r.receiving_organisation_id, receiving.name AS receiving_organisation_name,
            r.status, r.version, r.created_at, r.updated_at,
            r.created_at::text AS cursor_created_at
     FROM blood.request r
     JOIN directory.facility f ON f.id = r.hospital_facility_id
     JOIN platform.organisation receiving ON receiving.id = r.receiving_organisation_id
     WHERE r.hospital_facility_id = $1
       AND ($2::timestamptz IS NULL OR (r.created_at, r.id) < ($2::timestamptz, $3::uuid))
     ORDER BY r.created_at DESC, r.id DESC LIMIT $4`,
    [facilityId, before?.createdAt ?? null, before?.id ?? null, limit + 1]
  );
  const hasMore = result.rows.length > limit;
  const requests = result.rows.slice(0, limit);
  const last = requests.at(-1);
  return {
    requests,
    next: hasMore ? { createdAt: last.cursor_created_at, id: last.id } : null
  };
}
