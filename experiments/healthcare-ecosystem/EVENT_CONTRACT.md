# Healthcare event contract

Status: proposed for Milestone 0. This contract describes future events, not a running Kafka integration. Use fictional data only.

## Ownership

Blood coordination owns request lifecycle events. The integration module owns notification delivery attempts. Emergency Core does not receive dispatch commands from healthcare events.

## Event envelope

```json
{
  "eventId": "event-001",
  "eventType": "healthcare.blood.request.submitted",
  "schemaVersion": 1,
  "occurredAt": "2026-01-01T10:00:00Z",
  "aggregateId": "request-001",
  "aggregateVersion": 1,
  "correlationId": "correlation-001",
  "payload": {
    "requestId": "request-001",
    "receivingOrganisationId": "service-001",
    "status": "submitted"
  }
}
```

Use a stable event identifier for deduplication. The aggregate identifier is the request identifier. Aggregate version follows the committed request version. Timestamps use UTC. Correlation identifiers connect related operations without including personal details.

## Proposed event types

| Event | When emitted |
| --- | --- |
| healthcare.blood.request.submitted | A new request is committed. |
| healthcare.blood.request.acknowledged | Staff explicitly acknowledge a request. |
| healthcare.blood.request.coordinating | Staff begin coordination. |
| healthcare.blood.request.ready_for_collection | Staff record readiness for collection. |
| healthcare.blood.request.closed | Coordination is closed. |
| healthcare.blood.request.cancelled | An allowed cancellation is committed. |
| healthcare.blood.request.expired | An agreed expiry rule is applied. |
| healthcare.blood.request.assigned | Staff assignment is recorded. |

Expiry and assignment rules require partner review. An event is a record of a completed change, not an instruction to perform a medical action. Assignment events do not change the request lifecycle version unless the model is revised to include assignment changes in that version.

## Payload rules

Lifecycle events contain the request identifier, receiving organisation identifier and resulting status. Transition events may include the previous status. Assignment events contain the request and assignment references. Do not include names, phone numbers, slip images, diagnoses, blood groups or free-text notes in the first contract.

Consumers must validate the event type and schema version. Unknown versions should be recorded for review rather than silently interpreted as an older version. Additive optional fields may be introduced after compatibility review; breaking changes require a new version.

## Publication and consumption

1. Commit the request change, transition history and outbox event in one database transaction.
2. Publish committed outbox records after the transaction succeeds.
3. Retry failed publication without creating a new event identifier.
4. Consumers must tolerate duplicate delivery and record processed event identifiers.
5. Use the request identifier as the proposed Kafka message key for lifecycle ordering.
6. Record failed processing for later review. Do not treat a failed notification as a failed request.

Delivery is at least once. Ordering across different requests is not guaranteed. Consumers should check versions and avoid applying older state over newer state. Assignment ordering and its version strategy need a separate decision before implementation.

## Topic proposal

A healthcare blood coordination topic is proposed for lifecycle events. The final topic name, partition count, retention, consumer groups and retry policy remain open. Do not reuse Emergency Core dispatch command topics for blood coordination.

## Notification boundary

A notification consumer may create a delivery attempt from an eligible event. Delivery success is not staff acknowledgment. The request remains available in the staff queue if notification delivery fails. Automated calls and escalation are outside this milestone.

## Acceptance checks

- A committed submission produces one outbox record.
- A rolled back transition produces no publishable event.
- Repeated publication keeps the same event identifier.
- Duplicate consumption does not create duplicate notification attempts for the same delivery purpose.
- An older event cannot overwrite a newer request view.
- An unknown schema version is surfaced for review.
- Notification failure does not change request state.

## Related documents

- [Domain model](DOMAIN_MODEL.md)
- [Relational model](RELATIONAL_MODEL.md)
- [API contract](API_CONTRACT.md)
- [Architecture decisions](../../ARCHITECTURE_DECISIONS.md)
