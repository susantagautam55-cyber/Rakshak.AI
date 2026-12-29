export async function listFacilities(pool) {
  const { rows } = await pool.query(
    \`SELECT facility.id, facility.name, facility.organisation_id
     FROM directory.facility AS facility
     JOIN platform.organisation AS organisation
       ON organisation.id = facility.organisation_id
     WHERE facility.status = 'active'
       AND organisation.status = 'active'
     ORDER BY facility.name, facility.id\`
  );
  return rows;
}

export async function listBloodServices(pool) {
  const { rows } = await pool.query(
    \`SELECT id, name
     FROM platform.organisation
     WHERE type = 'blood_service' AND status = 'active'
     ORDER BY name, id\`
  );
  return rows;
}

export async function isActiveBloodRequestDestination(pool, facilityId, receivingOrganisationId) {
  const { rows } = await pool.query(
    \`SELECT facility.id
     FROM directory.facility AS facility
     JOIN platform.organisation AS hospital
       ON hospital.id = facility.organisation_id
       AND hospital.status = 'active'
     JOIN platform.organisation AS receiving
       ON receiving.id = $2
       AND receiving.type = 'blood_service'
       AND receiving.status = 'active'
     WHERE facility.id = $1
       AND facility.status = 'active'
     LIMIT 1\`,
    [facilityId, receivingOrganisationId]
  );
  return rows.length === 1;
}

export async function attachFacilityNames(pool, requests) {
  if (!Array.isArray(requests)) throw new Error("INVALID_REQUEST_LIST");
  const ids = [...new Set(requests.map(request => request.hospital_facility_id).filter(Boolean))];
  if (!ids.length) return requests.map(request => ({ ...request, hospital_facility_name: null }));
  const { rows } = await pool.query(
    "SELECT id, name FROM directory.facility WHERE id = ANY($1::uuid[])",
    [ids]
  );
  const names = new Map(rows.map(row => [row.id, row.name]));
  return requests.map(request => ({
    ...request,
    hospital_facility_name: names.get(request.hospital_facility_id) ?? null
  }));
}

export async function attachFacilityAndOrganisationNames(pool, requests) {
  if (!Array.isArray(requests)) throw new Error("INVALID_REQUEST_LIST");
  const facilityIds = [...new Set(requests.map(request => request.hospital_facility_id).filter(Boolean))];
  const organisationIds = [...new Set(requests.map(request => request.receiving_organisation_id).filter(Boolean))];
  const [facilities, organisations] = await Promise.all([
    facilityIds.length
      ? pool.query("SELECT id, name FROM directory.facility WHERE id = ANY($1::uuid[])", [facilityIds])
      : { rows: [] },
    organisationIds.length
      ? pool.query("SELECT id, name FROM platform.organisation WHERE id = ANY($1::uuid[])", [organisationIds])
      : { rows: [] }
  ]);
  const facilityNames = new Map(facilities.rows.map(row => [row.id, row.name]));
  const organisationNames = new Map(organisations.rows.map(row => [row.id, row.name]));
  return requests.map(request => ({
    ...request,
    hospital_facility_name: facilityNames.get(request.hospital_facility_id) ?? null,
    receiving_organisation_name: organisationNames.get(request.receiving_organisation_id) ?? null
  }));
}
