# Healthcare feature and database mapping

Status: design proposal only. No database, accounts, persistent patient
records or live provider integration are implemented. The current POV hub uses
the empty in-memory shape in `care-hub-store.js`. Any future persistence
requires roadmap approval, partner review, privacy and security design, and
recorded retention and access rules.

## Persistence principle

Do not assume that one database must serve every Rakshak feature. Each
feature should have a clear owner, data contract, access boundary, retention
rule and persistence adapter. Choose a storage system from the data and
operational requirements of that feature, not from the point-of-view page.

A point of view is an interface, not automatically a separate database.
Patient, doctor and hospital views may use the same care-request service
because they work on the same request lifecycle, but each view still receives
only the fields allowed by its role and the current consent. Separate a
feature's store when its security boundary, operational owner, availability
needs, retention rules or data shape justify it. Reuse an engine only when
those requirements fit.

PostgreSQL is a candidate for workflows that need relational constraints and
transactions, such as care requests, consent changes, lifecycle events and a
transactional notification outbox. This is a candidate, not an approved
deployment choice. A separate service or database can be considered for
blood coordination or other domains when partner ownership, isolation or
operational requirements call for it.

Files such as a future hospital slip should not be stored as ordinary database
rows or placed in notification payloads. If a real upload is ever approved,
evaluate private encrypted object storage, short-lived access, malware checks,
metadata minimization, retention and deletion as a separate design. No upload
or file storage is implemented now.

A static provider directory or notice board does not need a database merely
because other modules may use one. Start with static, version-controlled
fixtures while the content is fictional. Consider a store only when an
authorized operator needs to maintain the content and the access, audit and
retention rules have been reviewed.

Emergency Core remains a separate domain and decision boundary. Reusing
infrastructure does not mean sharing patient records, tables, permissions or
dispatch authority. Healthcare records must never trigger emergency dispatch,
change a review decision or expose live location or ambulance assignment data.

## Feature mapping

| Feature or POV | Future tables | Purpose | Boundary |
| --- | --- | --- | --- |
| Provider directory | `healthcare.providers`, `healthcare.facilities`, `healthcare.provider_services` | Fictional provider and service listings | Reference data only; no real identities or live matching |
| Pharmacy catalog | `healthcare.pharmacy_catalog` | Fictional medicine availability labels | No stock, prescription or dispensing claim |
| Patient POV | `healthcare.consent_scopes`, `healthcare.care_requests`, `healthcare.request_events` | Appointment and refill request status, consent state and history | Synthetic identifiers only; no medical history or real patient records |
| Doctor POV | `healthcare.care_requests`, `healthcare.request_events` plus consent-filtered summary views | Manual review queue and masked summaries | Must check consent before returning summaries; no automatic approval or alert |
| Hospital POV | `healthcare.facilities`, `healthcare.provider_services`, aggregate views over `healthcare.care_requests` | Facility profile, service listings and request overview | Aggregate counts only; no unrestricted clinical details |
| Pharmacy POV | `healthcare.pharmacy_catalog`, `healthcare.refill_requests`, `healthcare.request_events` | Refill queue and fictional availability updates | No fulfillment, billing or dispensing integration |
| Blood coordination POV | `healthcare.blood_requests`, `healthcare.blood_request_events`, `healthcare.staff_roster`, `healthcare.notification_plans`, `healthcare.notification_attempts`, `healthcare.delivery_receipts` | Request queue, duty roster and simulated notification status | No real slips or patient details; delivery is not acknowledgment |
| Notices board | `healthcare.notices`, `healthcare.notice_audiences`, `healthcare.notice_views` | Role-filtered announcements and important updates | Editorial placeholders only; not an emergency alert or broadcast service |
| Responder preview | `healthcare.handoffs`, `healthcare.consent_scopes` plus masked read-only view | Simulated handoff and consent-limited emergency card | No dispatch, GPS, routing, assignment or live ambulance coordination |
| Access and audit | `healthcare.audit_events`, `healthcare.access_events` | Record who viewed or changed a synthetic record | Append-only entries with minimal fields; no sensitive payloads in logs |
| Emergency Core | Existing `emergency_core` incident history, review queue and outbox | Separate synthetic lifecycle and manual review | Separate schema and decision boundary; no healthcare-triggered dispatch |

## Relationships

- `care_requests` reference a synthetic patient identifier, a provider or
  facility identifier and request type.
- `request_events` and `blood_request_events` reference their parent request
  and record status changes without duplicating full patient details.
- `consent_scopes` gate what the doctor, responder and other role views can
  return.
- `staff_roster` and notification records belong to the blood coordination
  workflow and must not expose clinical details.
- `notices` target roles or audiences, not individual clinical records.
- `audit_events` reference an actor role and a minimal resource identifier.

## Before any database implementation

- Confirm the milestone is allowed by the roadmap and obtain the required faculty, partner and institutional review.
- Define the owner, data contract and persistence boundary for each feature.
- Define synthetic identifier rules and reject real patient or staff data until a separately approved use case exists.
- Define role permissions, consent checks and field masking for every API and view; a hidden UI control is not an access boundary.
- Define retention, deletion, backup, outage recovery and incident response procedures for each store.
- Keep notification payloads free of clinical details and keep delivery separate from acknowledgment.
- Keep Emergency Core's data and decision boundary separate from healthcare workflows.
- Provide migration, adapter, backup and rollback plans before replacing an in-memory preview.
- Do not store uploaded files, medical history or real patient records as part of this design-only milestone.

## Current implementation

`care-hub-store.js` exposes a versioned, synthetic-only empty state for the
blank POV hub. It validates the state shape and declared collection types;
it does not validate individual future records, authenticate users or enforce
server-side access. The POV hub and dedicated Hospital and Pharmacy pages
render empty states only. No database driver, connection string, account
system, upload or browser storage is used.
