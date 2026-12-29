# Healthcare acceptance plan

Status: proposed checks for Milestone 0. These are not test results. All fixtures must be fictional.

## Persistence

- A person can have multiple organisation memberships without creating another person.
- An external identity pair cannot link to two people.
- A request cannot reference a missing facility or organisation.
- A failed transaction leaves no partial request, transition or outbox record.
- A repeated submission with identical content returns the original request.
- Reusing a submission key with different content returns a conflict.

## Workflow

- A submitted request appears in the receiving organisation's queue.
- Explicit staff acknowledgment changes the state and creates a history entry.
- A notification receipt does not acknowledge a request.
- An assignment must belong to the receiving organisation.
- A stale version cannot overwrite a newer transition.
- A cancelled request cannot advance through the ordinary workflow.
- Patient views distinguish acknowledgment, coordination underway and readiness for collection.

## API and interface

- Patient directory results contain only active facilities and active blood-service organisations.
- A new request is rejected if the selected facility or receiving blood-service organisation is no longer active.
- A submission uses the current person context rather than a patient identifier supplied in the body.
- An identical retry with the same person and submission key returns the original request.
- Reusing the submission key with different facility or receiving-organisation selections returns a conflict.
- Patient history is scoped to the current person and uses bounded cursor pagination.
- Patient detail returns transition history only after the request is found within the current person's scope.
- Invalid input returns a consistent error without internal exception details.
- The patient route factory is not mounted until the application can supply a verified current-person context.
- Lists support bounded pagination and empty states.
- A failed submission retains its submission key for retry.
- A version conflict prompts the user to refresh.
- Existing interface components are reused where practical.
- The patient view can select from the current person's request history, including closed and cancelled requests.
- The patient view does not display organisation-wide queue totals, staff workload or coordinator controls.
- The coordinator view displays the organisation queue and does not present the patient-only request history as an organisation queue.
- When a patient selects a request after a coordinator status change, the patient-facing status and history reflect that same request state.

## Coordinator queue

- The sample workflow follows submitted → acknowledged → coordinating → ready_for_collection → closed.
- The coordinator who acknowledged the request is the one who starts coordination and records readiness in the workflow preview.

- Every blood request identifies the requesting facility and receiving blood-service organisation.
- The organisation queue displays both references so staff can identify the origin and destination of a request.
- The coordinator read service returns requests only for the supplied receiving organisation and includes the requesting facility name.
- The coordinator response does not include the patient's person ID, name or clinical information.
- The hospital read service lists only requests associated with the supplied facility.
- Hospital request detail returns transition history only after the request is found within that facility.
- Hospital read results include the receiving blood-service name and do not include patient person identifiers.
- Hospital request views cannot change coordinator-owned workflow states.
- A coordinator transition locks and updates only a request belonging to the supplied receiving organisation.
- A coordinator transition requires the expected request version and a valid next state.
- A coordinator transition commits the request, history entry and outbox event together, or rolls all three back.
- The coordinator service receives person and membership references from its caller; a future HTTP route must not be exposed until those references come from the verified signed-in context.
- Queue entries do not include patient names, blood groups, medical details or document contents in the first workflow.
- A delivery-provider receipt cannot change a request to acknowledged.
- Only an explicit coordinator action records acknowledgment and ownership.
- Handover changes ownership only after the intended on-duty coordinator accepts it.
- A coordinator can distinguish submitted, acknowledged, coordinating, ready-for-collection, closed and cancelled states.
- A request cannot move directly from acknowledged to ready for collection; coordination must first be recorded as underway.
- Ready-for-collection and closed do not imply that a transfusion occurred.
- A cancelled request remains available in its history with its original facility and receiving-organisation references.

## Events and recovery

- A committed transition creates a corresponding outbox record.
- A rolled back transition produces no publishable event.
- Restarting publication preserves event identifiers.
- Duplicate delivery does not create duplicate notification attempts for the same purpose.
- An older event cannot overwrite a newer request view.
- Unknown event versions are surfaced for review.
- Notification failure leaves the request and staff queue intact.

## Evidence

Record the test command, environment, result and relevant limitations for each check. Mark checks not yet implemented as pending. Do not interpret synthetic results as evidence of clinical or operational readiness.

## Related documents

- [Implementation plan](IMPLEMENTATION_PLAN.md)
- [Domain model](DOMAIN_MODEL.md)
- [Relational model](RELATIONAL_MODEL.md)
- [API contract](API_CONTRACT.md)
- [Event contract](EVENT_CONTRACT.md)
