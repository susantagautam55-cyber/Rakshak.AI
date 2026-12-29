import { randomUUID } from "node:crypto";

function requiredText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function optionalUuid(value) {
  return value === null || value === undefined ||
    (typeof value === "string" && value.trim().length > 0);
}

export async function appendAuditOutboxEvent(client, event) {
  if (!client || typeof client.query !== "function" ||
      !event || typeof event !== "object" || Array.isArray(event)) {
    throw new Error("INVALID_AUDIT_OUTBOX_INPUT");
  }

  const id = event.id ?? randomUUID();
  const sourceEventId = event.sourceEventId ?? null;
  const actorPersonId = event.actorPersonId ?? null;
  const resourceId = event.resourceId ?? null;
  const reasonCode = event.reasonCode ?? null;
  const correlationId = event.correlationId ?? null;
  const occurredAt = event.occurredAt ?? new Date();

  if (!requiredText(id) ||
      !requiredText(event.eventType) ||
      !["person", "service", "system"].includes(event.actorType) ||
      (event.actorType === "person" && !requiredText(actorPersonId)) ||
      (event.actorType !== "person" && actorPersonId !== null) ||
      !requiredText(event.resourceType) ||
      !optionalUuid(sourceEventId) ||
      !optionalUuid(resourceId) ||
      !requiredText(event.operation) ||
      !["success", "failure", "denied"].includes(event.outcome) ||
      !optionalUuid(correlationId) ||
      (reasonCode !== null && !/^[a-z0-9_.-]{1,64}$/.test(reasonCode)) ||
      !(occurredAt instanceof Date) || !Number.isFinite(occurredAt.getTime())) {
    throw new Error("INVALID_AUDIT_OUTBOX_EVENT");
  }

  await client.query(
    `INSERT INTO audit_outbox.event (
       id, event_type, source_event_id, actor_type, actor_person_id,
       resource_type, resource_id, operation, outcome, reason_code,
       correlation_id, occurred_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      id, event.eventType, sourceEventId, event.actorType, actorPersonId,
      event.resourceType, resourceId, event.operation, event.outcome,
      reasonCode, correlationId, occurredAt
    ]
  );
  return id;
}
