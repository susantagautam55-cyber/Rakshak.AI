# Healthcare ecosystem foundation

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

The directory is available in the simulated care portal at `experiments/accident-detection/frontend/care-portal.html`. Requests are held in memory for the page session and are not saved to a database. The preview limits requests to 20 and preserves existing requests when the limit is reached.

The directory supports search by provider name, location, type and service. Pharmacy cards also show a fictional medicine availability list. These entries are static examples, not stock, prescription or dispensing information.

The directory should work on mobile and desktop. Show provider type, fictional location and available services. Include loading, empty and error states. Clearly label all content as simulated.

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

These changes remain part of the in-memory preview. Runtime verification is deferred until the planned university review.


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

The timeline and its summary are in memory and reset with the preview. Runtime verification remains paused until the university review.

Timeline summaries also report the number of omitted intermediate events. The first event and the latest 49 events are retained when the 50-entry limit is exceeded. Action counts cover retained entries only. A denied doctor view does not disclose omitted counts.

Regression cases cover timeline summaries, returned-data isolation and retention. These cases have been added but are not yet run; runtime verification is paused until the university review.

### Strict filter validation

Request queues and the provider directory reject unknown filter names instead of silently ignoring misspelled filters. Both interfaces also require plain filter objects, preventing inherited values from changing a query unexpectedly. Supported filters continue to combine as documented.

Regression cases have been added for unknown and inherited filter values. They have not been executed; runtime verification remains paused for the planned university review.

Filter validation checks all own keys, including symbol keys, so unsupported filter fields cannot be silently ignored. Request and directory filters accept plain objects only; inherited filter values are rejected.

### Consent update validation

Consent changes accept plain objects with supported boolean fields only.
Inherited fields and symbol keys are rejected before any consent setting changes.
Regression cases have been added but remain unexecuted pending university review.

### Notification plan registration

The simulated queue checks that a plan has a supported channel, a known message
type, the matching priority and the expected idempotency key before registration.
A repeated matching plan does not create a second queue entry. This is a local
preview only: it does not send notifications or establish recipient consent.
Consent must be checked when creating the plan and again before any future live
delivery. Regression cases for malformed plans have been added but not run.

### Coordinator workload selection

The simulated workload selector ranks on-duty coordinators by active ownership
and pending acknowledgments, with staff ID as the tie-breaker. An escalated
request counts toward both the primary and backup until it is acknowledged.
The selector requires two distinct on-duty coordinators; otherwise the manual
process is required. This is a preview, not a staffing guarantee or a live
assignment. Regression cases are written but have not been executed.

### Phase 1 boundary

The workload selector is a separate helper. The current blood preview uses its two fixed coordinator roles, not the workload selector. The helper does not establish clinical priority or staffing capacity. All preview state is local to the browser.

Phase 1 is a source-level simulation milestone. Regression cases are written, but runtime verification remains deferred. Do not treat this handoff as a passing test report or approval for a live pilot.


## Durable notification outbox experiment

The PostgreSQL notification outbox is a separate synthetic-only persistence experiment. Apply `001_notification_outbox.sql` to a disposable PostgreSQL database before using `notification-postgres.js`.

The adapter persists notification plans and provider-receipt history in one transaction, enforces idempotency keys, records retry attempts, and supports cancellation. Pending work can be claimed with a short lease. Claims use row locking with `SKIP LOCKED`, so concurrent workers do not receive the same unexpired lease. Expired leases become claimable after a worker stops, allowing a later process to recover queued work.

A claim is only a database reservation. This module does not send push notifications, SMS, voice calls, or in-app messages. It does not connect to a provider, schedule an emergency response, or authorize dispatch. All rows are constrained to synthetic records. The stored fields are routing identifiers and delivery metadata, not patient records or clinical content.

The PostgreSQL integration test uses a disposable PostgreSQL 16 service in GitHub Actions. It checks idempotent registration, conflicting keys, receipt history, duplicate receipt handling, retry limits, stale-attempt rejection, concurrent claims, expired-lease recovery and cancellation. A passing synthetic test does not establish live delivery reliability or readiness for patient data.

The adapter also exposes a read-only outbox summary for queued, sent, delivered, failed and cancelled records, the number currently claimable, and the oldest queued timestamp. These counters are intended as a future observability input; no Grafana dashboard or production alert is configured.

This persistence experiment does not replace the planned Kafka event backbone. It contains no Kafka producer or consumer. Future healthcare event publication must happen only after the corresponding PostgreSQL transaction commits, with idempotent consumers and no route from healthcare events into emergency dispatch.


## Healthcare event publication through Kafka

New notification registration writes two records in the same PostgreSQL transaction: the notification plan and a synthetic event in `notification_events_outbox`. If either insert fails, neither record commits. Re-registering the same idempotency key does not create a second event.

The event publisher claims one event with a short database lease and a unique per-claim token, commits that claim, and then publishes to the dedicated `healthcare.notifications` topic. It marks the event published only after Kafka acknowledges the send. If the broker accepts a message but the acknowledgement is lost, the event remains pending and can be sent again after its lease expires. Delivery is therefore at least once, not exactly once; downstream consumers must deduplicate by the stable event ID and reject conflicting content.

The event envelope contains a schema version, stable event ID, event type, timestamp, simulation marker, and limited notification routing metadata. It does not include patient notes, clinical details, uploaded documents, or blood-slip contents. The topic is separate from Emergency Core topics. This publisher does not create incidents, issue dispatch commands, or call notification providers.

The disposable PostgreSQL and Kafka integration test checks transactional event creation, idempotent registration, acknowledgement-loss redelivery, stable event identity, publication-state recovery, and protection against a stale publisher completing a newer lease even when both attempts use the same worker ID. This remains a synthetic integration experiment, not a live notification service or approval for patient data.


The matching consumer adapter validates the exact event envelope and rejects unknown fields, invalid UTF-8, oversized payloads, unsupported topics, mismatched Kafka keys, and invalid routing metadata. It stores accepted events in a separate inbox keyed by stable event ID and commits the Kafka offset only after the database transaction succeeds. A repeated event with identical content is acknowledged without creating another inbox row; a conflicting payload for the same event ID is rejected without advancing the offset. The consumer is an isolated persistence adapter only—it does not trigger notification delivery, clinical decisions, incident creation, or dispatch.


### Synthetic lifecycle event planning

The lifecycle planner applies the existing receipt, retry and cancellation rules to a simulated notification record. It returns a stable event identity and routing-only metadata for sent, delivered, failed, retried and cancelled transitions. Duplicate receipts and repeated cancellation do not produce another event.

This is a pure planning helper. It does not yet write lifecycle events to PostgreSQL, publish them to Kafka, or change the existing queued-event consumer contract. The next integration must commit each state change and its event together, and support ordered lifecycle events without changing the meaning of existing queued events. Coordinator acknowledgement and escalation are separate future work.


### Synthetic coordinator response planning

The coordinator response planner evaluates acknowledgement and escalation using the existing message policy. For urgent blood requests it proposes a backup alert after four minutes without acknowledgement, and manual review after the backup timeout. Acknowledgement stops escalation.

The caller must supply the backup creation time when checking the backup timeout. This helper only proposes actions: it does not persist acknowledgements, send alerts, authorize coordinators, or dispatch anything. Repeated checks may propose manual review again; durable action deduplication and transactional storage are still required.


### Synthetic lifecycle journal (batch 106)

The lifecycle store locks the notification row and records receipt, retry or cancellation changes together with a journal event in one PostgreSQL transaction. Apply migrations 001 through 004 in order. Receipt replay and repeated cancellation do not add journal entries. Retries require the expected attempt number; stale requests are rejected rather than starting another attempt.

The journal is not yet published to Kafka. The existing queued-event publisher and consumer only handle queued events. Lifecycle publication and consumption need a separate compatible contract before integration. These are synthetic experiments, not live provider delivery.

### Lifecycle publisher (batch 107)

Migration 005 adds publication leases to the synthetic lifecycle journal. The publisher sends one event at a time to `healthcare.notification.lifecycle` with a stable event ID and waits for broker acknowledgement before marking it published. Failed sends remain available after the lease expires. A crash after acknowledgement can cause duplicate publication, so consumers must deduplicate by event ID.

The lifecycle topic is separate from the queued notification topic. A lifecycle consumer and real-broker integration test are still needed. The unit tests use a fake producer; the PostgreSQL integration test checks journal publication using that same fake. This is not live notification delivery.

### Lifecycle inbox (batch 108)

Migration 006 creates a separate lifecycle inbox. The consumer validates the simulated event contract, stores each event once, and commits the Kafka offset only after the database transaction succeeds. Replays with identical payloads are accepted; conflicting payloads are rejected.

Unit tests cover validation and transaction ordering. A real Kafka-to-PostgreSQL lifecycle integration test is still pending. This inbox records events only; it does not send notifications or update coordinator decisions.

## Coordinator notification read model

The synthetic PostgreSQL read model in `coordinator-notification-view.js` returns the current delivery state, channel, priority, attempt count and recent lifecycle journal entries for one notification key. History is bounded to 1–100 entries (50 by default); the response reports how many older entries were omitted. Unknown keys return null.

This is a backend experiment, not a connected dashboard or live notification service. Journal history describes notification lifecycle changes only; it does not establish coordinator acknowledgement, escalation, or actual contact. The existing blood coordination preview remains separate and in memory.

## Coordinator notification queue (batch 111)

`coordinator-notification-queue.js` lists synthetic outbox records in idempotency-key order, with an optional delivery-state filter and a page size of 1–100. Pass the returned nextCursor as after for the next page; null means no further page was observed. The cursor is not a snapshot: concurrent changes can affect later pages. This is a read-only notification queue, not a list of blood requests or coordinator acknowledgments. No live delivery or UI connection is enabled.

## Preview notification details (batch 112)

The existing blood coordination preview now lists its in-memory simulated notifications and filters them by delivery state. This view is not connected to the PostgreSQL coordinator queue or Kafka. Reset clears the preview; no real notifications are sent. The backend queue remains a separate experiment.

## Coordinator read service (batch 113)

`coordinator-read-service.js` exposes the existing synthetic PostgreSQL queue and detail reads through an injected query pool. It does not expose an HTTP endpoint or connect the browser preview to the database. Queue cursors remain non-snapshot. Unit tests cover delegation and invalid input before queries.

## Coordinator read adapter (batch 115)

The read adapter wraps the coordinator read service for a future integration. Queue pages retain the existing cursor and filter contract. Detail results explicitly distinguish a missing notification from a found one; database failures still propagate. It is not an HTTP endpoint and does not connect the browser, send notifications, or use real patient data.

## Coordinator read handlers (batch 116)

The transport handlers translate queue and detail requests into adapter calls. They accept bounded page/history limits and return a missing-record result for unknown keys. Read failures pass to the caller. These handlers are not mounted on a server; the browser still uses its independent in-memory preview. No live notification service is enabled.

## Coordinator browser client (batch 117)

The browser client builds read-only queue and detail requests for the proposed preview routes. A fetch function is injected so the client can be tested without a running server. It distinguishes missing details from read failures and expects simulated responses. The routes are not mounted and the existing blood preview is not yet using this client.

## Preview router (batch 118)

The preview router registers read-only notification list and detail handlers on an injected router, using an injected PostgreSQL query pool. Mounting it at /preview/coordinator matches the browser client's default paths. This factory does not start a server or connect the browser UI. It is for synthetic local experiments only; the existing preview remains independent.

## Optional backend mount (batch 119)

The backend exports an Express app. A local test harness can call app.locals.mountSyntheticCoordinatorPreview(pool) before starting the app. This mounts the synthetic read-only routes at /preview/coordinator. The pool must be supplied by the harness; the normal server does not open a database or enable these routes automatically. The browser client still needs a same-origin host and UI integration. Do not use real patient data in this experiment.

## Backend queue panel (batch 120)

The existing blood coordination page includes a separate, manually loaded, read-only backend queue panel. It uses the coordinator browser client and supports next-page navigation and notification detail. It does not change the in-page simulation or send notifications. The preview backend must be mounted with a synthetic query pool and served on the same origin as the page. The normal static preview alone cannot supply this API. The panel reports unavailable when the backend is not present. The frontend panel tests run with the backend simulation test command.
