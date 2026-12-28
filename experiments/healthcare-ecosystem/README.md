# Healthcare ecosystem foundation

> **Canonical healthcare direction:** This directory is the chosen,
> actively maintained healthcare experiment. It stays pure, in-memory,
> synthetic-only and aligned with the shared Kafka/PostgreSQL plans described
> in `experiments/emergency-core/`.
>
> **Consolidation note:** The earlier standalone four-role Express + SQLite
> demo in `experiments/health-ecosystem/` is frozen as a legacy reference and
> must not be extended as the target architecture. It introduced accounts,
> sessions and a persistent medical-style schema that are outside the roadmap
> scope for this milestone.
>
> **Verification note:** The automated unit/regression tests in this directory
> run with `node --test experiments/healthcare-ecosystem/*.test.js` and in CI.
> Passing them does not establish live delivery, pilot readiness or
> university-supervised runtime verification, which remains deferred.

## Scope

The healthcare ecosystem is a separate, long-term Rakshak module. It shares the planned PostgreSQL and Kafka foundation with Emergency Core, but keeps its own tables, event types and workflows. Emergency Core remains the priority.

This first phase is a design and synthetic-data experiment only. It does not support real patients, medical records, prescriptions, live provider matching, medicine delivery or emergency dispatch.

## Proposed roles

- Patient: explore fictional providers and submit a simulated appointment request.
- Clinician: review fictional appointment requests.
- Pharmacy: maintain a fictional service listing.
- Hospital: maintain a fictional facility listing.

Roles describe future workflows, not implemented accounts or permissions.

## First milestone

Build a small fictional provider directory with hospitals, clinicians and pharmacies. Use a common provider identifier and provider type, with type-specific details kept separate. Start with read-only listing and filtering. The existing care portal also supports simulated appointment and refill requests. The directory can fill the request form, and the clinician view can review requests. Manual entry remains available.

## Data and events

Use a separate healthcare schema in the shared PostgreSQL database. Keep emergency tables unchanged. Use synthetic identifiers and clearly marked fictional records. Do not store patient health information.

Kafka events should use a healthcare namespace and a versioned envelope. Publish only after the related database change is committed, using an outbox when event publishing is introduced. Consumers must tolerate duplicate delivery. No healthcare event may trigger emergency dispatch.

## Interface

The provider directory is available in the patient and care team portal at `experiments/accident-detection/frontend/care-portal.html`. Requests stay in the current browser session and are not saved to a database. The portal accepts up to 20 requests and keeps existing entries when that limit is reached.

The directory supports search by provider name, location, type and service. Pharmacy listings include a small sample medicine catalogue. The availability shown there is not live stock information and does not approve prescriptions or dispensing.

The directory should work on phones and desktop computers. Provider cards show the service type, location and available services. The page should explain when no providers match a search and when information is unavailable. Any sample data must be identified as such.

## Before a real pilot

A real pilot requires a defined partner and use case, independent clinical and privacy review, applicable legal and institutional approval, and a reviewed plan for consent, access, retention and deletion. Synthetic tests do not establish clinical safety or readiness.

## Initial checks

- Only explicitly synthetic records are accepted.
- Provider types and identifiers are validated.
- Directory filters return predictable results.
- Empty results are handled without errors.
- Emergency Core behavior is unchanged.

## Request follow-up

The patient and doctor views show request totals by status. The totals cover the full visible queue, not the current filters. A doctor can manually mark an approved appointment or refill request as completed and add an optional follow-up note. This requires doctor consent. Completed requests remain in the history and cannot be completed again.

Completion changes the request status for the current session. It does not book an appointment, dispense medicine, contact a provider or trigger emergency dispatch. The session resets when the page is reloaded.

## Queue breakdown

The portal includes an expandable breakdown by request type and provider, including manual entries. Counts cover the full visible queue, independent of filters. Doctor breakdowns are hidden when doctor consent is disabled. Counts are calculated from the current in-memory requests and are not stored separately.

## Directory search

Search also matches medicine names in the sample catalogue. The availability filter shows pharmacies with at least one catalogue item in the selected state. It can be combined with provider type and search. This is a static example, not a live inventory check.

## Request timelines

Each simulated request has a timeline of submission, edits, review, cancellation and completion. Patient and consented doctor views can expand the timeline. The original submission and the most recent 49 subsequent entries are retained. When intermediate events have been omitted, the timeline displays a notice. Reaching 50 entries alone does not mean that an event has been omitted. Timelines reset when the page reloads and do not represent real clinical records.

## Pending request editing

Patients can discard an unsaved edit or save changed details while a request is pending. Saving unchanged details does not add a timeline entry. Cancelling a pending request requires confirmation and cannot be undone in the preview.

Completed requests show the optional simulated follow-up note in both the patient and consented clinician views. These actions remain local to the current preview session.

## Queue filters and handoff preview

Patient and doctor queues can be filtered by request status, type and provider. Each queue has a clear-filters control. Queue totals continue to describe the full visible queue.

The simulated handoff selector offers two predefined patterns. Both are synthetic labels only and do not contact emergency services or run a live detection model. Clearing an inactive handoff and setting consent to its current value do not create additional audit entries.

## Preview refinements

The directory shows a result count and supports clearing all directory filters. Patient request cards show the clinician's review note. Review and completion timestamps are retained separately so completion does not overwrite the displayed review time. Review notes must be text and are limited to 200 characters.

## Queue ordering

Patient and clinician queues can be sorted by submission time, newest or oldest first. Equal timestamps use the request number as a stable tie-breaker. Clearing filters restores newest first. Sorting does not change request records or their timelines.

## Shared queue logic

Patient and clinician views use the same filtering and ordering functions. Filters combine status, request type and provider without changing the original queue. Request transitions use one timestamp for the record, timeline and audit entry. These are in-memory preview guarantees, not database transactions.

## Preview capacity

The patient queue shows remaining request slots. All requests count toward the 20-request session limit, including cancelled and completed requests. Submission is disabled when the preview is full. Reloading resets the simulated session; this is not persistent storage.

## Queue and accessibility refinements

The queue summary reports full-queue status totals and the number of matching requests after filtering. Patient and clinician tabs support arrow keys, Home and End. The preview audit log retains the most recent 20 events and reports how many older events were omitted. This bounded in-memory log is not a durable audit trail.

## Provider context

The portal uses a shared directory lookup for provider-linked requests. Patient and clinician request cards display the fictional provider name, location and type. Manual requests remain separate from directory-linked requests. Provider lookup returns a copy of the record, including its service list.

Directory information is for the simulated preview only. It does not establish real provider availability, prescription approval or medicine supply.

## Pharmacy catalog preview

Selecting a fictional pharmacy shows the number of available and unavailable catalog entries. These counts describe the demo catalog only. A refill request still requires separate simulated clinician review; the catalog does not approve a request or reserve stock.

The selection can be cleared explicitly without removing the item text. Editing the item or changing the request type also clears the provider link. The remaining text is treated as a manual entry.

### Fictional pharmacy request context

The care portal allows an optional catalog selection after choosing a fictional pharmacy. The selected medicine name and availability are recorded as a submission-time snapshot on the request. Both patient and doctor previews show this context. Manual requests remain supported.

Availability is fictional, does not reserve stock, and does not approve a request. Review and completion remain separate simulated actions. No prescription, dispensing, or real pharmacy integration is performed.

### Refill queue filters

Patient and doctor previews can filter requests by the fictional catalog snapshot: available, unavailable, or no catalog selection. The filter combines with provider, request type, and lifecycle status. Selecting a snapshot excludes appointment requests.

The queue breakdown counts refill snapshots independently of approval status. Counts describe the full visible queue, not only filtered results. Doctor queue information remains hidden when doctor consent is disabled.

### Request lifecycle guidance

Request cards show the next simulated step based on the current status. Pending requests await review, and approved requests await completion. Declined, cancelled, and completed requests show their terminal state. These labels do not schedule appointments, dispense medicines, or contact providers.

### Provider queue preview

The store exposes a simulated provider queue for a directory provider ID or the manual-entry bucket. It applies the same request filters and returns counts for the matching records. Doctor consent is required; a denied view returns no requests or counts.

This is a clinician preview, not provider authentication or a production access-control boundary. Provider queues do not contact a hospital, doctor or pharmacy.

Both portal views show pending and approved counts for the currently filtered queue. The full-queue breakdown remains separate.

### Appointment coordination preview

Appointment queues can be retrieved for a fictional hospital, clinician or manual entry. Pharmacy providers are rejected for appointment queues. The queue respects doctor consent and supports the shared status filters.

The full queue breakdown includes appointment counts by provider and lifecycle status. These are request counts, not confirmed bookings or available time slots. Editing a pending appointment preserves its provider link. Approval and completion remain separate simulated actions.

### Workload categories

Appointment and refill summaries distinguish requests awaiting review, approved requests awaiting simulated completion, and closed requests. Closed includes declined, cancelled and completed requests.

These counts describe the current in-memory session. They do not represent staffing capacity, confirmed appointments or medicine stock.

### Provider workload

Provider queue results include open and closed counts for the filtered requests. Open means pending or approved; closed means declined, cancelled or completed. The dashboard also shows these categories for each provider in the full queue.

Workload counts are not staffing estimates. They do not reserve appointment slots or medicine inventory.

### Provider workload by request type

The provider queue returns workload totals and a separate open/closed breakdown for appointments and refills. The dashboard shows open appointments and refills for each provider, including manual entries.

The breakdown follows the current queue filters. When doctor consent is disabled, provider queue data is not returned. These figures describe simulated requests, not available staffing or appointment capacity.

### Appointment and pharmacy queue summaries

The care portal exposes separate simulated appointment and refill queues. Both accept the existing request filters and require doctor consent. A denied summary returns no counts.

Appointment summaries contain request counts and open/closed workload. Pharmacy summaries also count the selected fictional medicine availability labels. These labels are a snapshot from the sample directory, not live stock or a prescription decision.


### Combined directory search

When a medicine availability filter is selected, medicine-name searches match only catalog entries with that status. Provider names, locations and services remain searchable. The directory still shows the full fictional catalog for each matching pharmacy.


### Request search

Patient and doctor queues support case-insensitive search by request ID, item name or selected fictional medicine name. Search combines with the existing status, type, provider and catalog filters. Notes and request details are not searched. Clearing filters also clears search and restores newest-first ordering.


### Workload filtering

Both request views can filter open or closed work. Open includes pending and approved; closed includes declined, cancelled and completed. Workload combines with search and the other filters. Clearing filters resets workload and search as well.


### Directory and queue navigation

The fictional directory can be filtered by location, provider type, search text and medicine availability. Its summary counts matching providers by type and location. The portal displays the matching type totals.

Request queues can also be sorted by most recent update. Newest and oldest refer to submission time; recently updated uses the last change time. Sorting does not change stored request order.

Consent updates are validated together before either setting changes. Invalid values or unknown fields are rejected.


### Queue validation and audit timestamps

Provider queue filters are validated before a doctor view is recorded. Invalid filters do not create a patient-view audit event. The selected provider and queue type cannot be overridden by additional filters.

Both portals show open and closed counts for the filtered results. Simulated triage creation and clearing use one timestamp per action for the event and its audit entry. Clearing an inactive event does not add an audit entry.

These changes remain part of the in-memory preview. Automated regression tests cover the local behavior; live runtime verification remains deferred until the planned university review.


### Session drafts

Request cards show their reference ID and last update time. Patient detail edits and clinician review or follow-up notes are kept in memory while changing queue filters. Saving, discarding or cancelling a patient edit clears its draft. Clinician drafts are cleared when doctor consent is disabled.

Drafts are not persisted across page reloads and are not submitted until the corresponding action is taken. The preview remains fictional and does not contact providers.

### Audit retention summary

The patient preview shows the total number of session audit events, the allowed and denied counts among retained events, and the number omitted from the preview. The latest 20 events are retained. Omitted events are counted but their details are not stored. This is an in-memory demonstration, not a persistent audit trail.

### Audit actors and history access

The retained audit preview separates allowed and denied events by patient, doctor, responder and system actor. Actor counts describe only the retained events, not omitted events.

Request history summaries distinguish consent denial from an empty history. Doctor history access is blocked when doctor consent is disabled; the patient can still view their own simulated history.

### Timeline overview

The request timeline shows the latest retained event and counts of retained actions. Counts describe only the events still in the preview. When the timeline limit is reached, the first event and recent events are kept; intermediate events may be omitted. A denied doctor view returns no timeline entries or action counts.

The timeline and its summary are in memory and reset with the preview. Automated regression tests cover the in-memory behavior; live verification remains deferred until the university review.

Timeline summaries also report the number of omitted intermediate events. The first event and the latest 49 events are retained when the 50-entry limit is exceeded. Action counts cover retained entries only. A denied doctor view does not disclose omitted counts.

Regression cases cover timeline summaries, returned-data isolation and retention and run in the automated test suite; live runtime verification remains paused until the university review.

### Strict filter validation

Request queues and the provider directory reject unknown filter names instead of silently ignoring misspelled filters. Both interfaces also require plain filter objects, preventing inherited values from changing a query unexpectedly. Supported filters continue to combine as documented.

Regression cases cover unknown and inherited filter values and run in the automated test suite; live runtime verification remains paused for the planned university review.

Filter validation checks all own keys, including symbol keys, so unsupported filter fields cannot be silently ignored. Request and directory filters accept plain objects only; inherited filter values are rejected.

### Consent update validation

Consent changes accept plain objects with supported boolean fields only.
Inherited fields and symbol keys are rejected before any consent setting changes.
Regression cases run in the automated test suite; live runtime verification remains pending university review.

### Notification plan registration

The simulated queue checks that a plan has a supported channel, a known message
type, the matching priority and the expected idempotency key before registration.
A repeated matching plan does not create a second queue entry. This is a local
preview only: it does not send notifications or establish recipient consent.
Consent must be checked when creating the plan and again before any future live
delivery. Regression cases for malformed plans run in the automated test suite.

### Coordinator workload selection

The simulated workload selector ranks on-duty coordinators by active ownership
and pending acknowledgments, with staff ID as the tie-breaker. An escalated
request counts toward both the primary and backup until it is acknowledged.
The selector requires two distinct on-duty coordinators; otherwise the manual
process is required. This is a preview, not a staffing guarantee or a live
assignment. Regression cases run in the automated test suite.

### Phase 1 boundary

The workload selector is a separate helper. The current blood preview uses its two fixed coordinator roles, not the workload selector. The helper does not establish clinical priority or staffing capacity. All preview state is local to the browser.

Phase 1 is a source-level simulation milestone. Automated regression tests run locally and in CI, but live runtime verification remains deferred. Do not treat this handoff as approval for a live pilot.

## Delivery adapter design

A design-only boundary for future notification delivery adapters, consent rechecking, durable deduplication, receipt handling and manual fallback is documented in [NOTIFICATION_ADAPTER_DESIGN.md](NOTIFICATION_ADAPTER_DESIGN.md). It is not implemented and does not authorize live messaging.

## Healthcare service pages

The [healthcare workspace](../accident-detection/frontend/healthcare-hub.html) brings the patient, clinical review, hospital, pharmacy, blood and responder sections together. The [hospital appointment desk](../accident-detection/frontend/hospital-pov.html) uses the appointment service and keeps changes in the current browser session. [Blood Services](../accident-detection/frontend/blood-pov.html) opens the existing [blood coordination workspace](../accident-detection/frontend/blood-coordination.html), which uses the shared request, staff and notification modules.

The patient and clinical review pages link to the [care portal](../accident-detection/frontend/care-portal.html). Pharmacy and responder pages explain which connected services are not available yet. These pages use clear service names and a short development environment notice. They do not imply that a hospital, pharmacy, patient account, messaging provider or emergency service is connected.

All current activity remains in browser memory. No real bookings, patient records, pharmacy stock, blood availability or emergency dispatch are handled by these pages.

## Future database mapping

A design-only mapping from each feature and POV to future PostgreSQL tables, access boundaries and data-minimization gates is in [DATABASE_MAPPING.md](DATABASE_MAPPING.md). It does not add a database, accounts or persistent records to the project.

## Synthetic hospital appointments

The in-memory appointment workflow is composed from the existing visit queue, slot capacity helper, message contract and notification queue. New appointment requests can create routine-priority alert plans for a synthetic hospital coordinator recipient.

- `hospital-appointment-workflow.js` validates patient-side requests against an offered slot, supports batch confirmation, coordinator completion and cancellation, patient cancellation, notification planning and coordinator workload summaries.
- `hospital-slot-capacity.js` counts confirmed and completed visits against a single date-and-time slot. Pending requests do not reserve confirmed capacity, but they reduce the remaining intake allowance; cancelled requests release capacity.
- Optional visit `recipientId` values are fictional routing identifiers only. Consent is supplied per recipient and channel when a status notification is planned.
- Request, confirmation, completion and both cancellation directions use separate message templates. The existing notification queue deduplicates plans by recipient, channel and message ID. Request alerts and patient-cancellation updates target the coordinator; confirmation, completion and coordinator-cancellation updates target the patient's synthetic recipient ID.

The workflow queues simulated notification plans only. It does not deliver push, SMS or voice messages, create real calendar bookings, authenticate a coordinator or patient, or perform atomic concurrent reservations. Patient ownership checks compare synthetic recipient IDs and are not authentication. A notification receipt is not a person's acknowledgment. Before a real pilot, implement authorization, durable audit history, atomic capacity reservation, send-time consent checks and an agreed manual fallback.

Run the connected tests with:

`node --test experiments/healthcare-ecosystem/hospital-appointment-workflow.test.js experiments/healthcare-ecosystem/hospital-appointment-browser.test.js experiments/healthcare-ecosystem/hospital-slot-capacity.test.js experiments/healthcare-ecosystem/hospital-visit-queue.test.js`

All records and recipient IDs in these tests are fictional.

This is a service-layer experiment and is not yet wired into `care-portal.html`. The browser portal's appointment preview remains a separate session-only flow. Do not treat both as authoritative appointment stores. Connecting them requires one agreed API boundary, slot-time representation and status mapping.

### Hospital POV browser preview

The dedicated hospital POV page loads the same appointment service modules through browser globals in dependency order. Its session-only sample queue supports patient-side sample requests, coordinator confirmation and completion, coordinator cancellation and patient-cancellation simulation. It displays slot capacity and queued notification plans. The page does not connect to the separate care-portal request store, and the two queues must not be synchronized as separate authorities.

The page uses fixed sample slots and synthetic patient references. Refreshing resets its fixtures and actions. It has no login, live identity verification, persistent audit store, real calendar availability or notification delivery. The Pages deployment workflow copies each healthcare module referenced by the hospital page; the deployment regression test checks this relationship.

## Synthetic blood coordination workflow

The existing `blood-coordination.html` page is the interactive synthetic coordinator preview; `blood-pov.html` is its navigation and scope page, not a second queue. The preview reuses `blood-request-preview.js`, `staff-roster.js`, the shared message contract, notification planner and notification queue.

The preview demonstrates a fictional patient request, primary and backup coordinator roles, delivery simulation, coordinator acknowledgment, a controllable four-minute backup escalation, manual fallback outcomes, pending handover/acceptance/expiry, arrangements-ready and close transitions. The demonstration clock is independent of wall-clock time. A notification receipt is not acknowledgment; the coordinator must explicitly acknowledge. If two on-duty coordinators are not available, the preview directs the operator to the manual process.

The blood modules and page script are isolated so their browser globals can be loaded together without sharing top-level lexical declarations. The browser test exercises initial request, delivery, acknowledgment, completion of the coordination workflow, backup escalation and manual fallback. Run it with:

`node --test experiments/healthcare-ecosystem/blood-coordination-browser.test.js`

No real blood slips, photos, patient identifiers, phone numbers, live SMS, push, voice calls or emergency dispatch are supported. The preview does not assess compatibility, guarantee inventory, allocate blood or replace the organization's own verification and paperwork.


### Patient portal blood request intake

The care portal now includes a separate blood request form. It records a selected sample location and a patient-reported confirmation that a hospital-issued request slip is available for in-person review. The slip is not uploaded, read or verified, and the form rejects submissions unless the user confirms that sample information only is being entered.

The intake and coordinator pages use `blood-coordination-session.js` to read and write one tab-scoped session. Patient submissions receive the same `BLD-####` identifier used by the coordinator queue, retain the selected location in the request history, and add an in-app notification plan to the existing queue. The patient portal can show coordinator acknowledgment and ownership after the shared session is loaded again.

This handoff works only in the same browser tab when session storage is available. It is not shared across tabs or devices, does not use a server, and does not authenticate the patient or staff. The notification remains queued in the local preview. No staff member is contacted. The two fixed coordinator roles are sample workspace entries, not a real roster. When both are not marked on duty, intake is refused and the existing manual contact procedure remains necessary.

The form does not collect blood group, units, diagnoses, names, phone numbers or medical documents. It does not check compatibility or stock, confirm a blood donation, arrange collection, replace Red Cross paperwork or enable live service use.

Run the connected regression tests with:

`node --test experiments/healthcare-ecosystem/blood-coordination-session.test.js experiments/healthcare-ecosystem/blood-coordination-browser.test.js`


Patient requests remain visible in the portal with their latest recorded status, responsible coordinator, recent history and a plain-language next step. The patient can explicitly refresh the view after returning from the coordinator page. Withdrawal is available only while the request is still awaiting acknowledgment, no coordinator owns it, and neither the primary nor backup alert has been sent or delivered. The portal asks for confirmation before the action. Withdrawal marks the request cancelled and cancels outstanding local notification-queue records; it does not recall a notice already sent or delivered. Once an alert has been sent or a coordinator has taken ownership, the portal removes the withdrawal action and directs the patient to contact the organisation directly. This is a local workflow guard, not authenticated ownership or a live cancellation service.
