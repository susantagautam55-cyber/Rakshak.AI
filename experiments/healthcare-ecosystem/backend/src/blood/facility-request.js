export async function getFacilityRequest(pool, requestId, facilityId) {
  if (typeof requestId !== "string" || !requestId.trim() ||
      typeof facilityId !== "string" || !facilityId.trim()) throw new Error("INVALID_REQUEST");
  const { rows } = await pool.query(
    `SELECT r.id, r.hospital_facility_id, f.name AS hospital_facility_name,
            r.receiving_organisation_id, receiving.name AS receiving_organisation_name,
            r.status, r.version, r.created_at, r.updated_at
     FROM blood.request r
     JOIN directory.facility f ON f.id = r.hospital_facility_id
     JOIN platform.organisation receiving ON receiving.id = r.receiving_organisation_id
     WHERE r.id = $1 AND r.hospital_facility_id = $2`,
    [requestId, facilityId]
  );
  return rows[0] ?? null;
}
