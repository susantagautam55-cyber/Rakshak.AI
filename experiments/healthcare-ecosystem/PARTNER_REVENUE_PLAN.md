# Healthcare partner and revenue plan

Status: proposal for synthetic workflow design. This is not a live service, pricing offer or approval to process patient data.

## Goal

Keep the Healthcare Ecosystem useful to organizations while Emergency Core remains a separate priority. Test whether institutions would pay for coordination and administrative tools, not for access to patient information. No revenue or adoption is assumed.

## First workflow: blood request coordination

1. A patient obtains a blood request slip from a hospital.
2. In a future approved pilot, the patient could submit a request for the relevant blood organization to review. The current prototype uses fictional requests only; it does not accept real slips.
3. A designated on-duty coordinator reviews the request and records acknowledgment or a reason it cannot be handled.
4. If the request is not acknowledged, a proposed escalation goes to an approved backup. A notification receipt is not acknowledgment.
5. The coordinator records the outcome; the patient receives an appropriate status update. The blood organization retains its own verification and paperwork.

The platform does not determine blood compatibility, guarantee availability, allocate blood or replace clinical decisions. No automated calls or live messages are enabled by this plan.

## Potential institutional services

| Partner | Administrative value to validate | Possible revenue |
| --- | --- | --- |
| Hospital | Appointment queue and service directory | Organization subscription |
| Blood organization | Request queue and duty coordination | Service agreement |
| Ambulance organization | Non-emergency fleet administration | Organization subscription |
| Pharmacy | Service listing and refill request coordination | Listing or software subscription |

These are hypotheses, not commitments. Essential emergency access should not depend on payment. Do not sell patient data or charge for priority in emergency care. Any future payment model needs partner, legal and ethical review.

## First validation

- Ask potential partners about current delays, workload and existing alternatives.
- Use fictional scenarios to measure time to acknowledgment, unresolved requests, duplicate notifications and coordinator workload.
- Record whether partners find the workflow useful and what they would pay for; distinguish interest from a signed agreement.
- Define pilot success criteria with partners before any pilot. Do not infer clinical safety or commercial demand from synthetic tests.

## Development sequence

1. Document partner workflows and revenue assumptions.
2. Extend synthetic request and coordinator workflows after reviewing existing open changes.
3. Test event contracts locally with simulated delivery and duplicate events.
4. Run a limited real Kafka integration test in a suitable environment when needed; do not require a multi-broker cluster for everyday development.
5. Seek appropriate partner, faculty, privacy, ethics and operational review before any real-data pilot.

No hardware purchase is needed for the first three steps. Sensor validation and distributed failure testing are separate later work. Keep healthcare events separate from Emergency Core decisions.

## Subscription scenario calculator

`subscription-scenario.js` is a local, synthetic planning helper, not a billing system. Supply non-negative integer values for organization count, monthly price per organization, monthly cost per organization and monthly fixed cost. Use one currency and one minor unit throughout (for example, paisa). No currency conversion is performed.

The result estimates monthly revenue, variable and total cost, balance, contribution per organization and the number of organizations needed to cover fixed cost. A null break-even count means a positive fixed cost cannot be covered at the given per-organization contribution. With zero fixed cost, zero organizations cover fixed cost; this does not imply a profitable business.

Example: 4 organizations, price 1000, variable cost 200 per organization and fixed cost 2400 gives revenue 4000, total cost 3200, balance 800 and break-even at 3 organizations. All amounts are fictional minor units. Taxes, churn, collection delays and other costs are excluded; include them in a separate model before making decisions.

Run the synthetic tests with `node --test experiments/healthcare-ecosystem/subscription-scenario.test.js`. The helper has no UI, database, payment integration or connection to patient records.

## Synthetic hospital visit queue

The hospital visit queue uses the existing provider directory to validate hospital services. It models requested, confirmed, completed and cancelled visits and summarizes counts by hospital. An optional synthetic recipient ID lets the preview prepare a status notification without adding a person's name, phone number or other contact details. Slot labels and IDs must be fictional.

Run `node --test experiments/healthcare-ecosystem/hospital-visit-queue.test.js` to check the workflow. This is an administrative prototype, separate from blood request coordination and Emergency Core.

## Synthetic hospital slot capacity

`hospital-slot-capacity.js` calculates available capacity for a fictional hospital, service and slot. Supply a non-negative integer capacity and simulated visit requests. Confirmed and completed visits count as occupying capacity; pending requests do not reserve confirmed capacity, but they reduce the remaining request allowance. Cancellation releases capacity. A slot identifier must represent one specific date-and-time window, not a reusable label such as every day's morning session. Over-capacity is reported rather than hidden.

The candidate list contains pending requests for the selected slot. It does not automatically confirm them or guarantee availability. Capacity is a planning snapshot, not a transactional booking system. Concurrent booking, historical occupancy and time-zone handling are not implemented.

Run `node --test experiments/healthcare-ecosystem/hospital-slot-capacity.test.js` for the synthetic checks. No live appointments or patient records are used.

### Explicit confirmation batches

`confirmSlotRequests` accepts a slot snapshot, simulated requests and selected visit IDs. It returns a new queue with eligible requests confirmed only if the whole selection fits the available capacity. Duplicate, unknown and ineligible selections are rejected. The original queue is unchanged.

This is an in-memory calculation, not a concurrency-safe booking transaction. A future persistent implementation needs atomic capacity checks and conflict handling. It does not send notifications or make real appointments.

## Synthetic appointment operations

`hospital-appointment-workflow.js` connects the visit queue, capacity calculation, notification templates and in-memory notification queue:

- A patient-side request must match exactly one offered hospital/service/date-time slot. Intake is capped by the unoccupied capacity so the pending queue cannot grow without limit.
- A request can produce a consent-checked, routine-priority notification plan for a synthetic hospital coordinator recipient.
- A coordinator can confirm a selected batch only when the full selection fits the slot's remaining capacity.
- A coordinator can cancel a pending or confirmed request and notify the patient. A patient can cancel their own simulated request and notify the hospital coordinator. A coordinator can mark a confirmed visit completed and prepare a patient update. Repeated or terminal-state transitions are rejected.
- Request, confirmation, completion and both cancellation directions produce separate message templates. Request alerts and patient-cancellation updates target a synthetic coordinator recipient; confirmation, completion and coordinator-cancellation updates target the request's synthetic patient recipient.
- The existing notification planner checks channel consent and creates per-channel idempotency keys. The existing queue deduplicates repeated plans. The workflow queues notification plans only; it does not send a message.
- The coordinator summary reports status counts, request totals by service, pending requests and capacity for supplied slot definitions.

Use explicit synthetic recipient IDs and consent fixtures only. The workflow plans and queues notifications; it never sends push, SMS or voice messages. A queued or delivered notification is not proof that a patient or coordinator read or acknowledged it.

The prototype does not implement accounts, real authentication or authorization, atomic database transactions, real calendar rules, or a persistent audit store. The patient cancellation helper only compares fictional recipient IDs; it is not an identity check. Those requirements must be designed before persistent deployment. A real implementation must recheck consent at send time, preserve a manual contact route and handle concurrent bookings atomically.

Run the connected regression tests with `node --test experiments/healthcare-ecosystem/hospital-appointment-workflow.test.js experiments/healthcare-ecosystem/hospital-slot-capacity.test.js experiments/healthcare-ecosystem/hospital-visit-queue.test.js`.

The service layer powers both the dedicated `experiments/accident-detection/frontend/hospital-pov.html` page and the appointment section of `care-portal.html` through one browser-session adapter. When session storage is available, both pages in the same browser tab read and update the same preview queue across navigation and reloads. The queue is not shared across tabs or devices, has no server-side source of truth, and does not provide authenticated ownership or concurrency-safe booking. If a storage write fails, the interface must state that the change remains only in page memory.
