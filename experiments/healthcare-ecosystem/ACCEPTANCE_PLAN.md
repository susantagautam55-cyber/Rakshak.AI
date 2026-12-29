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
- Patient views distinguish acknowledgment from readiness for collection.

## API and interface

- A submission uses the current person rather than a patient identifier supplied in the body.
- Invalid input returns a consistent error without internal exception details.
- Lists support bounded pagination and empty states.
- A failed submission retains its submission key for retry.
- A version conflict prompts the user to refresh.
- Existing interface components are reused where practical.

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
