# Health ecosystem (legacy standalone demo)

**Status: frozen reference demo, not the canonical healthcare direction.**

The canonical healthcare experiment is [`../healthcare-ecosystem/`](../healthcare-ecosystem/README.md).
It provides pure, in-memory, synthetic-only modules that integrate with the
care portal and blood-coordination previews and align with the long-term
Emergency Core architecture.

This directory is the earlier standalone four-role demo (patient, doctor,
hospital, pharmacy) built with Express and `node:sqlite`. It remains runnable
for reference and preserves the local setup notes in
[`DEVELOPMENT.md`](DEVELOPMENT.md) and the API/schema notes in
[`schema.md`](schema.md). Do not add new features here or treat its accounts,
sessions or persisted SQLite records as the target architecture. The
[roadmap](../../ROADMAP.md) keeps accounts, medical-record storage and live
provider integrations outside the next milestone; all data in this demo is
fictional and synthetic-only.

## Why it is not the canonical path

- It duplicates workflows that are already modelled in the in-memory
  `healthcare-ecosystem` modules and portal previews.
- It adds user accounts, persistent sessions and a SQLite medical-style schema
  that are not part of the approved research scope.
- Its automated coverage is a single smoke test, whereas the canonical modules
  have focused unit tests and are exercised by the portal/store tests in CI.

## Running the frozen demo

```sh
cd experiments/health-ecosystem/backend
npm ci
npm run seed
npm start
```

Run the smoke tests with `npm test` from that directory. The demo must only be
used with fictional data and must not be connected to real providers, patient
records or emergency dispatch.
