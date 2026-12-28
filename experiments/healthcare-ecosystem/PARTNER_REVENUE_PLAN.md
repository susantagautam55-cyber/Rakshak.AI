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
