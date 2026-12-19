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

Build a small fictional provider directory with hospitals, clinicians and pharmacies. Use a common provider identifier and provider type, with type-specific details kept separate. Start with read-only listing and filtering. Add synthetic appointment requests only after the directory is tested.

## Data and events

Use a separate healthcare schema in the shared PostgreSQL database. Keep emergency tables unchanged. Use synthetic identifiers and clearly marked fictional records. Do not store patient health information.

Kafka events should use a healthcare namespace and a versioned envelope. Publish only after the related database change is committed, using an outbox when event publishing is introduced. Consumers must tolerate duplicate delivery. No healthcare event may trigger emergency dispatch.

## Interface

The directory should work on mobile and desktop. Show provider type, fictional location and available services. Include loading, empty and error states. Clearly label all content as simulated.

## Before a real pilot

A real pilot requires a defined partner and use case, independent clinical and privacy review, applicable legal and institutional approval, and a reviewed plan for consent, access, retention and deletion. Synthetic tests do not establish clinical safety or readiness.

## Initial checks

- Only explicitly synthetic records are accepted.
- Provider types and identifiers are validated.
- Directory filters return predictable results.
- Empty results are handled without errors.
- Emergency Core behavior is unchanged.

## Simulated appointment requests

The appointment request model creates a pending request for a fictional hospital or clinician. It requires a demo identifier and an explicit simulation flag. Pharmacies do not accept appointments in this experiment.

Requests are not stored or sent to providers. There is no patient information, scheduling, notification or emergency dispatch. The next step is to design a simulated review workflow before adding persistence.

Run the tests from the repository root:

```sh
node --test experiments/healthcare-ecosystem/*.test.js
```
