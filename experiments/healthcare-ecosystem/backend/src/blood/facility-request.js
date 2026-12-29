export async function getFacilityRequest(pool, requestId, facilityId) {
  if (typeof requestId !== "string" || !requestId.trim() ||
      typeof facilityId !== "string" || !facilityId.trim()) throw new Error("INVALID_REQUEST");
  const { rows } = await pool.query(
    \`SELECT id, hospital_facility_id, receiving_organisation_id, status, version,
            created_at, updated_at
     FROM blood.request
     WHERE id = $1 AND hospital_facility_id = $2\`,
    [requestId, facilityId]
  );
  return rows[0] ?? null;
}
