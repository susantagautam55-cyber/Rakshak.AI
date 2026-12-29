import { randomUUID } from "node:crypto";
import { appendAuditOutboxEvent } from "../storage/audit-outbox.js";
import { transaction, appendEvent } from "../storage/transaction.js";
import { isActiveBloodRequestDestination } from "../directory/participating.js";
import { proposeTransition } from "./lifecycle.js";

export async function submitRequest(pool, personId, input, organisationPool = pool) {
  const { submissionKey, hospitalFacilityId, receivingOrganisationId } = input;
  if (![personId, submissionKey, hospitalFacilityId, receivingOrganisationId].every(
    value => typeof value === "string" && value.trim().length > 0
  )) throw new Error("INVALID_INPUT");

  const previous = await pool.query(
    `SELECT id, patient_person_id, hospital_facility_id, receiving_organisation_id,
            status, version, submission_key, created_at, updated_at
     FROM blood.request
     WHERE patient_person_id = $1 AND submission_key = $2`,
    [personId, submissionKey]
  );
  if (previous.rows.length) {
    const request = previous.rows[0];
    if (request.hospital_facility_id !== hospitalFacilityId ||
        request.receiving_organisation_id !== receivingOrganisationId) {
      throw new Error("SUBMISSION_CONFLICT");
    }
    return { request, created: false };
  }

  const available = await isActiveBloodRequestDestination(
    organisationPool, hospitalFacilityId, receivingOrganisationId
  );
  if (!available) throw new Error("DIRECTORY_SELECTION_UNAVAILABLE");

  return transaction(pool, async client => {
    const inserted = await client.query(
      `INSERT INTO blood.request
        (id, patient_person_id, hospital_facility_id, receiving_organisation_id,
         status, version, submission_key)
        VALUES ($1, $2, $3, $4, 'submitted', 1, $5)
        ON CONFLICT (patient_person_id, submission_key) DO NOTHING
        RETURNING id, patient_person_id, hospital_facility_id,
                  receiving_organisation_id, status, version, submission_key,
                  created_at, updated_at`,
      [randomUUID(), personId, hospitalFacilityId, receivingOrganisationId, submissionKey]
    );
    if (!inserted.rows.length) {
      const existing = await client.query(
        `SELECT id, patient_person_id, hospital_facility_id, receiving_organisation_id,
                status, version, submission_key, created_at, updated_at
         FROM blood.request WHERE patient_person_id = $1 AND submission_key = $2`,
        [personId, submissionKey]
      );
      const request = existing.rows[0];
      if (!request || request.hospital_facility_id !== hospitalFacilityId ||
          request.receiving_organisation_id !== receivingOrganisationId) {
        throw new Error("SUBMISSION_CONFLICT");
      }
      return { request, created: false };
    }

    const request = inserted.rows[0];
    await client.query(
      `INSERT INTO blood.transition
        (id, request_id, sequence, actor_person_id, next_status)
        VALUES ($1, $2, 1, $3, 'submitted')`,
      [randomUUID(), request.id, personId]
    );
    const sourceEventId = await appendEvent(
      client, request, "healthcare.blood.request.submitted", {
        requestId: request.id,
        receivingOrganisationId,
        status: request.status
      }
    );
    await appendAuditOutboxEvent(client, {
      eventType: "blood.request.submitted",
      sourceEventId,
      actorType: "person",
      actorPersonId: personId,
      resourceType: "blood_request",
      resourceId: request.id,
      operation: "submit",
      outcome: "success",
      reasonCode: "submitted"
    });
    return { request, created: true };
  });
}

async function transitionRequest(pool, organisationId, requestId, actor, input) {
  return transaction(pool, async client => {
    const found = await client.query(
      `SELECT id, receiving_organisation_id, status, version
       FROM blood.request
       WHERE id = $1 AND receiving_organisation_id = $2
       FOR UPDATE`,
      [requestId, organisationId]
    );
    const request = found.rows[0];
    if (!request) throw new Error("REQUEST_NOT_FOUND");
    const next = proposeTransition(request, input.nextStatus, input.expectedVersion);
    const updated = await client.query(
      `UPDATE blood.request SET status = $2, version = $3, updated_at = now()
       WHERE id = $1 AND receiving_organisation_id = $4
       RETURNING id, receiving_organisation_id, status, version, updated_at`,
      [requestId, next.status, next.version, organisationId]
    );
    if (!updated.rows.length) throw new Error("REQUEST_NOT_FOUND");
    await client.query(
      `INSERT INTO blood.transition
        (id, request_id, sequence, actor_person_id, actor_membership_id,
         previous_status, next_status, reason)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [randomUUID(), requestId, next.version, actor.personId, actor.membershipId,
       request.status, next.status, input.reason ?? null]
    );
    const sourceEventId = await appendEvent(
      client, updated.rows[0], "healthcare.blood.request." + next.status, {
        requestId,
        receivingOrganisationId: request.receiving_organisation_id,
        status: next.status
      }
    );
    await appendAuditOutboxEvent(client, {
      eventType: "blood.request.transitioned",
      sourceEventId,
      actorType: "person",
      actorPersonId: actor.personId,
      resourceType: "blood_request",
      resourceId: requestId,
      operation: "transition",
      outcome: "success",
      reasonCode: next.status
    });
    return updated.rows[0];
  });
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
  return transitionRequest(pool, organisationId, requestId, actor, input);
}
