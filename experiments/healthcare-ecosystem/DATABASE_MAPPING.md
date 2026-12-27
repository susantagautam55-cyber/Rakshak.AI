# Healthcare feature and database mapping

Status: design proposal only. No database, accounts, persistent patient
records or live provider integration are implemented. The current POV hub uses
the empty in-memory shape in `care-hub-store.js`. Any future persistence
requires roadmap approval, partner review, privacy and security design, and
recorded retention and access rules.

## Architectural rule

Use one shared PostgreSQL database with separate schemas and tables, not a
separate database for each point of view. Each POV is a role-scoped view or
query over shared records with explicit masking and consent checks. This
keeps fictional identifiers consistent across patient, doctor, hospital,
pharmacy, blood coordination and responder views while avoiding duplicate
clinical-style records.

Emergency Core remains isolated in its own schema. Healthcare records must
never trigger emergency dispatch, change a review decision or expose live
location or ambulance assignment data.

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

- Confirm the milestone is approved in the roadmap and with faculty review.
- Define synthetic identifier rules and reject real patient or staff data.
- Define role permissions, consent checks and masking for every POV view.
- Define retention, deletion, backup and incident response procedures.
- Keep notification payloads free of clinical details and keep delivery
  separate from acknowledgment.
- Keep Emergency Core in its separate schema and preserve its decision
  boundary.
- Provide migration, adapter and rollback plans before replacing the empty
  in-memory store.

## Current implementation

`care-hub-store.js` exposes empty collections matching the domains above. The
POV hub and dedicated Hospital and Pharmacy pages render empty states only.
No database driver, connection string, account system or browser storage is
used.
