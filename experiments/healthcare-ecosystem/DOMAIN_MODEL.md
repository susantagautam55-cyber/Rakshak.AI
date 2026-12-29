# Healthcare domain model

Status: proposed for Milestone 0. This is a logical model for review, not a database migration or approval to process real patient data. Use fictional records only.

## First workflow

A patient obtains a hospital blood request slip, submits a request for coordination, and receives updates from the participating blood service. Staff acknowledge the request and record coordination progress. The patient still completes the blood service's existing paperwork. The system does not establish blood compatibility, stock availability, medical urgency or fulfilment.

## Entities

| Entity | Purpose | Key relationships |
| --- | --- | --- |
| Person | Application reference for an individual | One person can have multiple memberships and patient requests. |
| Identity link | Reference to an external login identity | Each link belongs to one person; issuer and subject together identify the external identity. |
| Organisation | Hospital or blood service participating in the workflow | One organisation can have many memberships and requests. |
| Membership | A person's relationship with an organisation | Includes role, status and effective dates; a person may belong to multiple organisations. |
| Facility | A location operated by an organisation | One organisation may operate several facilities. |
| Blood request | A request for coordination | References the requesting person, hospital facility and receiving blood-service organisation. |
| Assignment | Staff coordination responsibility | References a request and a staff membership; reassignment preserves history. |
| Request transition | A recorded change in workflow state | Belongs to one request and records actor, time, previous and next state. |
| Notification attempt | Delivery attempt for a workflow update | References the request and recipient; delivery does not imply acknowledgment. |
| Consent record | Record of a person's agreement to a defined use | References person, purpose, scope, policy version and recorded time. |

## Identity and people

A doctor can use patient features with the same person account. Professional status is separate from organisation membership and is not inferred from a profile label. A staff member can belong to more than one organisation. A request must refer to the relevant membership when recording staff actions.

For the first synthetic workflow, assume the requesting person is the patient. Requests on behalf of another person require a separate relationship and partner review before support. Do not silently treat the requester and patient as the same person when that assumption changes.

## Request lifecycle

| State | Meaning | Next states |
| --- | --- | --- |
| Submitted | Request recorded for the receiving organisation | Acknowledged, cancelled, expired |
| Acknowledged | Staff member has explicitly acknowledged it | Coordinating, cancelled, expired |
| Coordinating | Staff are handling the request outside the app as needed | Ready for collection, cancelled, expired |
| Ready for collection | Staff have reported that the patient may contact the service for collection | Closed, cancelled |
| Closed | Coordination ended | None |
| Cancelled | Request withdrawn or cancelled with a reason | None |
| Expired | Request no longer active | None |

These are proposed states, not clinical decisions. The partner must confirm who can make each transition, how expiry works and what collection means. Closing a request does not prove that blood was transfused or collected. Corrections should be recorded as new events rather than rewriting history.

## Minimum first-milestone data

Use fictional identifiers, organisation and facility references, request status, creation and update times, and transition history. Keep the first implementation free of slip images, blood group, diagnoses, patient medical history and contact details. The slip upload and notification escalation require separate workflow and partner decisions.

## Consistency and failure

A request transition and its history entry should be saved together. A repeated submission should not create duplicate requests when the same submission identifier is reused. Concurrent updates must not silently overwrite each other. A notification failure must not reverse a valid request transition; record the failure and make it visible to the coordinator.

## Domain boundaries

Blood coordination owns request state. Directory owns organisation and facility listings. Platform owns person and membership references. Integration owns notification attempts. Emergency Core is outside this workflow and receives no dispatch commands from it.

## Questions for partner review

- Who receives requests and who is responsible when staff are unavailable?
- What information is necessary before the blood service can act?
- Who may cancel, expire or close a request?
- What does the patient do if the service is offline?
- What retention and deletion rules apply to each record?
- How will staff confirm that a request has been seen?

## Acceptance examples

1. A fictional patient submits a request to a fictional blood service.
2. A staff member acknowledges it; the patient sees the updated status.
3. A second staff member attempts a conflicting transition; the system reports the conflict.
4. A notification attempt fails; the request remains visible in the staff queue.
5. A cancelled request cannot be advanced through the ordinary workflow.
6. A patient can distinguish acknowledgment from collection readiness.

## Related documents

- [Database mapping](DATABASE_MAPPING.md)
- [Architecture](../../ARCHITECTURE.md)
- [Decision register](../../ARCHITECTURE_DECISIONS.md)
- [Roadmap](../../ROADMAP.md)

- [Proposed relational model](RELATIONAL_MODEL.md)
- [API contract](API_CONTRACT.md)
- [Event contract](EVENT_CONTRACT.md)
- [Implementation plan](IMPLEMENTATION_PLAN.md)
- [Acceptance plan](ACCEPTANCE_PLAN.md)
