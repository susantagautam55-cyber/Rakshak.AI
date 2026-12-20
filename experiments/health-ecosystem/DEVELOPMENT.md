# Health ecosystem: local demo guide

## Scope

The health ecosystem has its own Node.js API, SQLite database and four-role frontend. It is separate from the accident-detection research server. All records and workflows are fictional; do not enter real patient information or use this prototype for medical decisions or dispatch.

## Local setup

Use a recent Node.js version with the built-in `node:sqlite` module (Node 22.13+ or a compatible newer release). From the repository root:

```sh
cd experiments/health-ecosystem/backend
npm ci
npm run seed
npm start
```

Open http://127.0.0.1:3001/ in your browser. The backend serves the frontend and API on the same origin. The default database is `backend/data/health-ecosystem.sqlite` relative to the health ecosystem directory. Configuration is read from `backend/.env` if present; see `.env.example` for available settings. Use a disposable database for experiments.

The seed command creates fictional patient, doctor, hospital and pharmacy accounts and prints a temporary password when it creates accounts. On an existing database it does not reset existing passwords; retain the original demo password. Use the same configured database path for seed and server.

## Manual workflow checklist

1. Sign in as the fictional patient; view the profile and update the demo consent choices.
2. Create an appointment, a medicine request and a simulated ambulance request. Record the IDs or visible entries.
3. Sign in as the fictional doctor; review the appointment and medicine request and check the displayed status after a decision.
4. Sign in as the fictional pharmacy; review an approved order and advance its simulated fulfillment status.
5. Sign in as the fictional hospital; review the ambulance queue and create or review a blood event.
6. Return as the patient; check the updated requests and RSVP to an open blood event.
7. Record actual results, browser and Node versions, and any failures. Check empty lists and invalid transitions separately.

## Integration boundaries

- API routes are under `/api/v1`; the browser client uses relative URLs.
- The seeded patient identifier is `user-patient-01`. Some demo views may use this fixed fixture rather than a newly registered patient.
- The accident-detection service is a separate process; the health service is not yet a Kafka-connected emergency core.
- This checklist is a proposed manual verification procedure, not evidence that tests have passed. No real provider, prescription, ambulance, or hospital integration is enabled.
- See [schema.md](schema.md) for the intended contract; compare it with the current server and client before extending the prototype.

## Phase 1: Healthcare foundation

The portal API contract alignment is in progress on the phase-1-healthcare-foundation branch. The patient portal now includes a fictional profile editor. Consent updates use the patient profile endpoint, and blood event RSVPs use the event status returned by the API.

Patients can cancel pending appointments, medicine orders and simulated ambulance requests from their portal. These actions use the existing API transitions; completed or reviewed requests cannot be cancelled through these controls.

The doctor summary still uses the seeded demo patient. The four-role workflow requires runtime verification before merging. The existing smoke test only checks the server and static assets.

Research experiments are paused until university supervision is available. Use synthetic data only. Do not connect real patients or live dispatch services.
