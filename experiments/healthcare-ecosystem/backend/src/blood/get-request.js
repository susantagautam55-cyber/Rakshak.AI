export async function getPatientRequest(pool, requestId, personId) {
  if (typeof requestId !== "string" || !requestId.trim() ||
      typeof personId !== "string" || !personId.trim()) throw new Error("INVALID_REQUEST");
  const { rows } = await pool.query(
    `SELECT id, hospital_facility_id, receiving_organisation_id, status, version, created_at, updated_at
     FROM blood.request WHERE id = $1 AND patient_person_id = $2`,
    [requestId, personId]
  );
  return rows[0] ?? null;
}

export async function getOrganisationRequest(pool, requestId, organisationId) {
  if (typeof requestId !== "string" || !requestId.trim() ||
      typeof organisationId !== "string" || !organisationId.trim()) throw new Error("INVALID_REQUEST");
  const { rows } = await pool.query(
    `SELECT r.id, r.hospital_facility_id, f.name AS hospital_facility_name,
            r.receiving_organisation_id, r.status, r.version, r.created_at, r.updated_at
     FROM blood.request r
     JOIN directory.facility f ON f.id = r.hospital_facility_id
     WHERE r.id = $1 AND r.receiving_organisation_id = $2`,
    [requestId, organisationId]
  );
  return rows[0] ?? null;
}
