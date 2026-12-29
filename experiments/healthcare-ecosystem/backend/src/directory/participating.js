export async function listFacilities(pool) {
  const { rows } = await pool.query(
    `SELECT f.id, f.name, f.organisation_id
     FROM directory.facility f
     JOIN platform.organisation o ON o.id = f.organisation_id
     WHERE f.status = 'active' AND o.status = 'active'
     ORDER BY f.name, f.id`
  );
  return rows;
}

export async function listBloodServices(pool) {
  const { rows } = await pool.query(
    `SELECT id, name FROM platform.organisation
     WHERE type = 'blood_service' AND status = 'active'
     ORDER BY name, id`
  );
  return rows;
}
