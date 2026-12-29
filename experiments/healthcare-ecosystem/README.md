# Healthcare ecosystem foundation

See the [healthcare product specification](PRODUCT_SPEC.md) for the public landing page, shared dashboard, role workspaces and first integrated workflow. It describes the target experience, not completed screens.

> **Canonical healthcare direction:** This directory contains the healthcare
> backend foundation and synthetic interface previews. The target design gives
> each bounded data domain its own database, credentials and migration history.
> Identity is separate from personal profile, organisation membership and
> clinical records. Emergency Core retains separate storage and event access.
>
> **Consolidation note:** The earlier standalone four-role Express + SQLite
> application in `experiments/health-ecosystem/` is frozen as a legacy
> reference and must not be extended as the target foundation. It has a
> different account/session and SQLite data model. Do not migrate or reuse it
> without reviewing its design against the new identity and data boundaries.
>
> **Verification note:** The automated unit/regression tests in this directory
> run with `node --test experiments/healthcare-ecosystem/*.test.js` and in CI.
> Passing them does not establish live delivery, pilot readiness or
> university-supervised runtime verification, which remains deferred.

## Scope

The healthcare ecosystem is a separate Rakshak application and domain boundary. Each data domain has its own database, migrations and runtime credentials. The application may begin as a modular monolith, while database boundaries remain separate. Local development may use one PostgreSQL service with multiple logical databases; that is not production physical isolation. Emergency Core remains separate, with independently owned storage and restricted event access.

The backend now includes a synthetic-data persistence foundation for identity references, memberships, facilities, blood requests, request history and outbox records. Its protected route factories remain unmounted until real authentication and session security are implemented. The interface pages are still fictional previews. The project does not support real patients, medical records, prescriptions, live provider matching, medicine delivery or emergency dispatch.

## Proposed roles

- Patient: explore fictional providers and submit a simulated appointment request.
- Clinician: review fictional appointment requests.
- Pharmacy: maintain a fictional service listing.
- Hospital: maintain a fictional facility listing.

Roles describe future workflows, not implemented accounts or permissions.

## Current foundation

The synthetic provider directory and its read-only listing and filtering are available in the healthcare preview. The backend also provides active facility and blood-service directory reads, plus transactional blood-request operations and patient, coordinator and hospital service layers. The browser previews are not connected to the protected backend routes. Appointment and refill workflows remain preview features and are not part of the persisted healthcare backend workflow.

## Data and events

Use the separate domain databases described in `DATABASE_MAPPING.md`. New migration histories and runtime pools exist for identity, organisation, blood and notification; the legacy combined-schema migration chain remains only for synthetic regression tests. The blood patient, coordinator, hospital and outbox workloads use separate login identities and CONNECT restrictions. Notification has separate worker and recipient identities; row-level security restricts inbox data to the recipient context. The runtime-login provisioning SQL is not yet applied to a production server. Use fictional records only. The current blood workflow does not store real patient health information.

Each domain publishes only its own committed events. Write an outbox record in the same local transaction as the owning domain's change, then publish through the healthcare Kafka namespace using a domain service identity. Consumers must tolerate duplicate delivery and write results to their own database. Do not use cross-database transactions. Healthcare services must not publish to Emergency Core dispatch topics or trigger emergency dispatch.

## Interface

The directory is available in the healthcare portal at `experiments/accident-detection/frontend/care-portal.html`. The current canonical preview holds requests in page memory and does not save them to a database. The preview limits requests to 20 and preserves existing requests when the limit is reached. PR #129 separately proposes tab-scoped appointment and blood-request workflows, but that pull request remains open and unmerged; its state is not the canonical persistence model.

The directory supports search by provider name, location, type and service. Pharmacy cards also show a fictional medicine availability list. These entries are static examples, not stock, prescription or dispensing information.

The directory should work on mobile and desktop. Show provider type, fictional location and available services. Include loading, empty and error states. Clearly label all content as simulated.

The root landing page also contains a shared-workspace preview. It requests fictional profile options from the local public API, which runs the backend workspace model against sample memberships and returns workspace types. The page uses those types to populate the active-workspace selector. It is not a login system, does not retrieve approved memberships for a real person and does not grant access.

## Identity and session security

The backend identity resolver and route-context builder are provider-neutral
foundation code only. Before implementing login or mounting patient and staff
routes, follow [Sign-in and session security](SESSION_SECURITY.md). It records
the required session lifecycle, cookie controls, CSRF, account linking,
revocation and verification tests. No provider has been selected and no
session system is live.

The person record is independent of login identity and government documents.
Every child has their own person UUID. Family relationships do not grant
access by themselves; future dependent actions require a separately reviewed
guardian authorization. See
[Person identity and guardian model](PERSON_IDENTITY_AND_GUARDIAN_MODEL.md).
No document verification or guardian workflow is implemented.

## Before a real pilot

A real pilot requires a defined partner and use case, independent clinical and privacy review, applicable legal and institutional approval, and a reviewed plan for consent, access, retention and deletion. Synthetic tests do not establish clinical safety or readiness.

## Initial checks

- Only explicitly synthetic records are accepted.
- Provider types and identifiers are validated.
- Directory filters return predictable results.
- Empty results are handled without errors.
- Emergency Core behavior is unchanged.

## Request follow-up

The simulated portal shows request totals by status in the patient and doctor views. The totals cover the full visible queue, not the current filters. A doctor can manually mark an approved appointment or refill request as completed and add an optional follow-up note. This requires doctor consent. Completed requests remain in the history and cannot be completed again.

Completion is a preview status only. It does not book an appointment, dispense medicine, contact a provider or trigger emergency dispatch. The session is in memory and resets on reload.

## Queue breakdown

The portal includes an expandable breakdown by request type and provider, including manual entries. Counts cover the full visible queue, independent of filters. Doctor breakdowns are hidden when doctor consent is disabled. Counts are calculated from the current in-memory requests and are not stored separately.

## Directory search

Search also matches fictional medicine names. The availability filter shows pharmacies with at least one fictional medicine in the selected state. It can be combined with provider type and search. This is a static example, not a live inventory check.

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

## Role workspace previews

The main landing page includes public news and notices and a fictional workspace selector. The existing [healthcare overview](../accident-detection/frontend/healthcare-hub.html), [patient](../accident-detection/frontend/patient-pov.html), [doctor](../accident-detection/frontend/doctor-pov.html), [hospital](../accident-detection/frontend/hospital-pov.html), [pharmacy](../accident-detection/frontend/pharmacy-pov.html), [blood coordination](../accident-detection/frontend/blood-coordination.html) and [responder](../accident-detection/frontend/responder-pov.html) pages are previews, not signed-in workspaces.

The hospital page contains a static sample queue and facility preparation checklist. The blood coordination page simulates a patient submitting a request and a coordinator handling it. In that one browser session, the patient can select their sample requests while the coordinator has a separate organisation queue. The active sample lifecycle follows the backend state sequence: submitted, acknowledged, coordinating, ready for collection and closed. The preview does not use the healthcare database, create separate user sessions or send notifications. The patient and coordinator screens are not connected to each other across different browsers or devices.

## Database architecture

The target domain database map and current prototype-to-target migration work are documented in [DATABASE_MAPPING.md](DATABASE_MAPPING.md). The supporting [database boundaries](DATABASE_BOUNDARIES.md), [data classification](DATA_CLASSIFICATION.md) and [database security model](DATABASE_SECURITY_MODEL.md) define ownership and isolation. These documents do not mean future databases have already been provisioned.
