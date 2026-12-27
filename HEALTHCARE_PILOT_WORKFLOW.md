# Healthcare pilot workflow

## Goal
Prepare a hospital-approved blood request coordination pilot for Kushma. The initial problem is reaching Red Cross staff at night, not replacing hospital or Red Cross procedures. Target a demonstration in two weeks if feasible; do not promise a live date before partners and readiness checks agree.

## Scope and order
1. Map existing hospital and Red Cross procedures with staff; agree on responsibilities and fallback contacts.
2. Design a shared messaging service with typed messages, recipients, acknowledgment, delivery status and escalation.
3. Build a fictional blood-request preview: hospital slip submission, staff queue, acknowledgment, status updates and closure.
4. Add organization dashboards and staff duty assignment. Keep patient and staff experiences separate.
5. Review with partners, validate notification delivery and agree on escalation before any real pilot.
6. Add OPD booking and hospital-managed token estimates after the blood workflow is useful.
7. Expand to Baglung and then Pokhara only after local approval and evidence of value.

## Shared messaging
Healthcare and the Emergency Core may use the same delivery infrastructure, but each owns its own decision rules. Distinguish queued, sent, delivered, acknowledged, failed and escalated. Delivery is not acknowledgment. Support primary and backup recipients, duty schedules, retries and duplicate handling. A four-minute escalation is a proposed partner policy, not a guarantee. Automated calls require staff consent, a provider and a fallback; browser alerts cannot guarantee background delivery or override silent mode.

## Blood workflow
A patient or relative obtains the hospital slip and submits a photo. The assigned Red Cross coordinator receives an alert and acknowledges it. If unanswered, notify the backup under the agreed escalation policy. Staff communicate collection arrangements. Existing Red Cross forms, screening, compatibility checks and collection procedures remain in place. Never imply that submitting a request guarantees blood availability. Display the official contact and direct-call fallback.

## Delivery batches
- Batch 1: workflow and shared message contract, synthetic examples.
- Batch 2: fictional request lifecycle and role-specific views.
- Batch 3: staff notifications and acknowledgment preview.
- Batch 4: partner demonstration and operational review.
- Batch 5: approved pilot readiness and later OPD booking.

## Pilot gates
Obtain written institutional approval, designate primary and backup staff, agree on response and escalation procedures, and confirm applicable privacy and healthcare requirements. Review data minimization, access, retention, consent and incident handling with qualified reviewers. Use fictional data until approved. Test delivery, outages, duplicate requests, missed acknowledgments and manual fallback before launch. Keep the service optional and never delay direct contact with hospital or Red Cross.

## Business continuity
Seek an authorized institutional agreement before current contacts retire. Define pilot duration, responsibilities, handover, exit terms and any future pricing discussions. Do not charge patients for urgent blood requests or sell priority access. Measure acknowledgment time, unresolved requests and staff feedback before expansion.

## Existing work
Reuse the simulated care portal and provider directory where appropriate. Avoid duplicate files. Preserve the Kafka-backed Emergency Core and its separate university review; its runtime verification remains paused. No live dispatch or real patient data is authorized by this plan.

## Current implementation batch
The simulated contract in `experiments/healthcare-ecosystem/message-contract.js` models delivery and response separately. `blood-request-preview.js` models the request lifecycle and proposed four-minute escalation using an explicitly supplied clock. These modules are in-memory building blocks, not a running notification service. They do not send messages, schedule calls, accept slips or store patient data. The message contract is intended for extraction into shared infrastructure as integration is planned; do not connect it to the Emergency Core's live decision logic.

## Next batch
- Connect a fictional request and coordinator view to the existing healthcare preview without duplicating the care portal.
- Define an explicit message envelope and delivery adapter boundary before choosing a notification provider.
- Add deterministic examples for acknowledgment before escalation, backup acknowledgment after escalation, cancellation and failed delivery.
- Keep runtime verification and partner review separate from implementation. Record actual verification results when authorized.

## Ownership and fallback preview

The first coordinator to acknowledge a delivered alert becomes the request owner. Only that owner can mark arrangements ready or close the request. A backup alert does not itself transfer ownership. Staff may record a manual fallback request in the simulation; this does not place a call or confirm that anyone has responded.

Delivery retries are bounded to three attempts per message. The preview records delivery, retry and lifecycle events in an in-memory history. A failed or undelivered alert cannot be acknowledged. The demo does not establish real duty schedules, identity verification, durable audit storage or provider delivery guarantees.

Before a pilot, partners must agree on duty rosters, handover, manual contact procedures and responsibility when both coordinators are unavailable. Existing emergency and blood-bank contact channels remain the fallback. Do not wait for the application when urgent care is needed.

## Handover and unattended review preview

Ownership transfer requires a request from the current owner and acceptance by the intended on-duty recipient. The simulated handover expires after four minutes; expiry retains the original owner and requires manual review. A pending handover blocks completion.

An unanswered request can be flagged for manual review four minutes after the backup alert is created. Manual contact outcomes can be recorded as contacted or unreachable; neither outcome is a coordinator acknowledgment. The preview uses a manually advanced clock and does not schedule alerts or calls. Partners must approve deadlines, escalation contacts, ownership rules and fallback procedures before any live use. Runtime verification remains pending university review.

## Shared priority policy

The message contract now defines routine, urgent and critical timing policies. Blood requests use the urgent policy: four minutes to request a backup alert and four more minutes before manual review. Appointment and staff updates use routine timing. Emergency candidates have a separate proposed critical policy; this does not authorize dispatch or change Emergency Core decisions.

The policy helper calculates the next stage from supplied timestamps. It does not run a timer, send notifications, guarantee delivery or contact anyone. Timing values are prototype defaults requiring partner approval. The blood preview uses the shared policy for escalation rather than maintaining a second copy of those deadlines.

Next: define the delivery adapter boundary and notification deduplication before connecting a real provider. A design-only boundary note is in [experiments/healthcare-ecosystem/NOTIFICATION_ADAPTER_DESIGN.md](experiments/healthcare-ecosystem/NOTIFICATION_ADAPTER_DESIGN.md). Keep clinical details out of notification payloads and retain the existing manual contact route. Runtime verification remains paused until university review.

## Notification planning boundary

`notification-plan.js` creates simulated delivery plans for in-app, push, SMS and voice channels. Each channel requires explicit consent. Plans contain a message reference, recipient, template, priority and a stable per-recipient/channel idempotency key, not a slip image or clinical details.

This is not a delivery adapter or a persistent deduplication system. A future provider integration must enforce consent, store idempotency records durably, handle provider receipts and retries, and avoid treating delivery as acknowledgment. Voice escalation requires partner approval and an agreed manual fallback. The Emergency Core must retain its own decision authority.

Regression cases in `notification-plan.test.js` cover timing boundaries, consent and key stability and run in the automated test suite. Live runtime verification remains paused for university review.

## Simulated notification queue and receipts

The notification tracker registers a plan once per idempotency key. Repeated identical plans return the existing record; conflicting plans are rejected. Receipts are deduplicated by receipt ID within the notification. A receipt must match the current attempt, follow the delivery state transitions and not move time backwards. Failed deliveries may be retried up to the shared attempt limit.

The queue interface lists queued attempts and summarizes delivery states. It does not send messages or claim that a person has seen them. A delivered receipt is not an acknowledgment. The tracker uses caller-supplied in-memory records; it is not persistent storage and does not provide concurrency control.

Before a real adapter is enabled, implement durable storage with atomic deduplication and claims, authenticated provider callbacks, receipt verification, consent rechecking, retention limits and outage recovery. Define provider-specific receipt semantics and a manual fallback with partners. Do not connect this preview to live Emergency Core dispatch.

Regression cases for queue operations, duplicate receipts, stale attempts and retry limits run in the automated test suite. Live runtime verification remains paused for university review.

## Blood preview queue integration

The blood coordination page now uses the shared simulated notification queue for primary and backup in-app alerts. The controls record simulated delivery receipts and retries in the queue and request history. Cancelling a request or acknowledging through the other recipient cancels outstanding simulated alerts. A delivered alert remains in the history; cancellation cannot retract a real notification already sent.

The preview uses a fictional organization roster with coordinator and supervisor roles. Only on-duty coordinators are eligible for new assignments. Availability changes do not transfer ownership. The page disables completion actions for an off-duty owner; these browser controls are not authentication or authorization.

The queue and roster are in memory and reset with the preview. No staff accounts, real notifications, persistent records or live provider integrations are enabled. Real organization membership, authorization, concurrent ownership, consent and delivery reconciliation require separate implementation and partner review.

Regression cases for roster selection and notification cancellation run in the automated test suite. Live runtime testing remains paused for university review.

## Multi-request organization queue

The preview now retains multiple fictional requests in memory. The organization overview lists requests by attention priority, then creation time, with a stable ID tie-breaker. Staff can select a request to inspect its status and history. Closed and cancelled requests remain available in the preview selector; the queue helper can also return active requests only.

Submitting another fictional request does not discard earlier requests. Reset clears the entire simulated queue and notification history. This is a single-browser demonstration, not a shared staff dashboard or persistent service.

Regression cases cover ordering, independent updates and terminal-state filtering and run in the automated test suite. Live runtime testing remains paused for university review.

## Coordinator workload preview

The roster helper now summarizes active owned requests and submitted requests awaiting acknowledgment by their primary coordinator. It ranks on-duty coordinators by this combined workload, with staff ID as a stable tie-breaker. Supervisors and unavailable staff are excluded from the ranking.

This is a planning aid, not automatic assignment. It does not account for clinical urgency or shift capacity. Pending backup alerts count toward workload until acknowledgment. A supervisor should review assignments and agree on workload rules with the partner before any live use. Regression cases run in the automated test suite; live runtime verification remains paused.

## Organization queue filters and workload display

The blood coordination preview can show all requests, active requests or requests needing attention. Changing the filter clears the selection if the selected request is no longer visible. Submitting a fictional request returns the filter to all requests.

The overview displays each coordinator's owned requests and pending primary acknowledgments, alongside the unassigned total. Pending handovers do not change workload ownership until accepted. Closed and cancelled requests do not count toward active workload.

These counts are informational. The preview still uses the existing primary and backup assignment order; it does not automatically assign requests by workload. The ranking helper is available for future partner-reviewed assignment rules. The current two-person preview still uses its fixed primary and backup roles; the workload selector is not wired into the page. Counts do not represent clinical priority or staffing capacity.

Regression cases for workload ownership transfer and cancellation run in the automated test suite. Live runtime verification remains paused for university review.
