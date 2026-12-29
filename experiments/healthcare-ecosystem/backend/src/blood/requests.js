import { randomUUID } from "node:crypto";
import { transaction, appendEvent } from "../storage/transaction.js";
import { proposeTransition } from "./lifecycle.js";

export async function submitRequest(pool, personId, input) {
  const { submissionKey, hospitalFacilityId, receivingOrganisationId } = input;
  if (![submissionKey, hospitalFacilityId, receivingOrganisationId].every(
    value => typeof value === "string" && value.length > 0
  )) throw new Error("INVALID_INPUT");

  return transaction(pool, async client => {
    const inserted = await client.query(
      `INSERT INTO blood.request
        (id, patient_person_id, hospital_facility_id, receiving_organisation_id,
         status, version, submission_key)
        VALUES ($1, $2, $3, $4, 'submitted', 1, $5)
        ON CONFLICT (patient_person_id, submission_key) DO NOTHING
        RETURNING *`,
      [randomUUID(), personId, hospitalFacilityId, receivingOrganisationId, submissionKey]
    );
    if (!inserted.rows.length) {
      const existing = await client.query(
        "SELECT * FROM blood.request WHERE patient_person_id = $1 AND submission_key = $2",
        [personId, submissionKey]
      );
      const request = existing.rows[0];
      if (!request || request.hospital_facility_id !== hospitalFacilityId ||
          request.receiving_organisation_id !== receivingOrganisationId) {
        throw new Error("SUBMISSION_CONFLICT");
      }
      return { request, created: false };
    }
    const directory = await client.query(
      `SELECT f.id AS facility_id, receiving.id AS receiving_organisation_id
       FROM directory.facility f
       JOIN platform.organisation hospital
         ON hospital.id = f.organisation_id AND hospital.status = 'active'
       JOIN platform.organisation receiving
         ON receiving.id = $2 AND receiving.type = 'blood_service' AND receiving.status = 'active'
       WHERE f.id = $1 AND f.status = 'active'`,
      [hospitalFacilityId, receivingOrganisationId]
    );
    if (!directory.rows.length) throw new Error("DIRECTORY_SELECTION_UNAVAILABLE");

    const request = inserted.rows[0];
    await client.query(
      `INSERT INTO blood.transition
        (id, request_id, sequence, actor_person_id, next_status)
        VALUES ($1, $2, 1, $3, 'submitted')`,
      [randomUUID(), request.id, personId]
    );
    await appendEvent(client, request, "healthcare.blood.request.submitted", {
      requestId: request.id, receivingOrganisationId, status: request.status
    });
    return { request, created: true };
  });
}

async function transitionRequest(pool, requestId, actor, input, organisationId = null) {
  return transaction(pool, async client => {
    const found = organisationId === null
      ? await client.query("SELECT * FROM blood.request WHERE id = $1 FOR UPDATE", [requestId])
      : await client.query(
        "SELECT * FROM blood.request WHERE id = $1 AND receiving_organisation_id = $2 FOR UPDATE",
        [requestId, organisationId]
      );
    const request = found.rows[0];
    if (!request) throw new Error("REQUEST_NOT_FOUND");
    const next = proposeTransition(request, input.nextStatus, input.expectedVersion);
    const updated = organisationId === null
      ? await client.query(
        `UPDATE blood.request SET status = $2, version = $3, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [requestId, next.status, next.version]
      )
      : await client.query(
        `UPDATE blood.request SET status = $2, version = $3, updated_at = now()
         WHERE id = $1 AND receiving_organisation_id = $4 RETURNING *`,
        [requestId, next.status, next.version, organisationId]
      );
    if (!updated.rows.length) throw new Error("REQUEST_NOT_FOUND");
    await client.query(
      `INSERT INTO blood.transition
        (id, request_id, sequence, actor_person_id, actor_membership_id,
         previous_status, next_status, reason)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), requestId, next.version, actor.personId, actor.membershipId ?? null,
       request.status, next.status, input.reason ?? null]
    );
    await appendEvent(client, updated.rows[0], "healthcare.blood.request." + next.status, {
      requestId, receivingOrganisationId: request.receiving_organisation_id, status: next.status
    });
    return updated.rows[0];
  });
}

export async function recordTransition(pool, requestId, actor, input) {
  return transitionRequest(pool, requestId, actor, input);
}

export async function recordOrganisationTransition(pool, organisationId, requestId, actor, input) {
  if (typeof organisationId !== "string" || !organisationId.trim()) {
    throw new Error("INVALID_ORGANISATION");
  }
  if (typeof requestId !== "string" || !requestId.trim()) throw new Error("INVALID_REQUEST");
  if (!actor || typeof actor.personId !== "string" || !actor.personId.trim() ||
      typeof actor.membershipId !== "string" || !actor.membershipId.trim()) {
    throw new Error("INVALID_ACTOR");
  }
  return transitionRequest(pool, requestId, actor, input, organisationId);
}
