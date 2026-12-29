# Rakshak

See the [architecture decision register](ARCHITECTURE_DECISIONS.md) for proposed choices, owners and evidence required before acceptance.

[![Backend workflow](https://github.com/susantagautam55-cyber/Rakshak.AI/actions/workflows/backend-tests.yml/badge.svg?branch=main)](https://github.com/susantagautam55-cyber/Rakshak.AI/actions/workflows/backend-tests.yml)

Rakshak is a student-built research and software project with two separate technical areas: Emergency Core and a wider healthcare ecosystem. They are designed to work toward a connected-care vision, but they are not currently one integrated service. The repository contains synthetic experiments and a healthcare backend foundation developed with fictional records.

The foundation branch contains a synthetic healthcare backend with separate PostgreSQL migration histories and runtime pools for identity, organisation, blood coordination and notification. The blood database separates patient, coordinator, hospital and outbox-publisher login identities. The notification database separates worker and recipient logins and scopes recipient inbox reads with row-level security. Identity, Blood and Notification also write selected audit events to source-local outboxes inside their own transactions; the central audit database and relay are not yet implemented. The legacy combined-schema migration chain remains for regression tests only. The new databases are exercised with disposable synthetic integration tests; production databases, passwords and protected routes have not been configured.

These backend components are not a live healthcare API. Protected route factories and the authenticated route-composition adapter remain unmounted. No identity provider, real session verifier, login flow, application session store, browser cookie, CSRF middleware or account-recovery process is connected. The public server is limited to public content and fictional previews. No real patient records, live provider integrations, notifications, calls or emergency dispatch are enabled.

Emergency Core remains a separate deterministic incident-processing experiment with its own Kafka and PostgreSQL work. Its event pipeline is not connected to the healthcare backend, and it does not dispatch real emergencies. The [roadmap](ROADMAP.md) and [system architecture](ARCHITECTURE.md) explain the current boundaries and the remaining implementation stages.

Read the [vehicle-impact problem statement](PROBLEM_STATEMENT.md), [faculty research proposal](RESEARCH_BRIEF.md), [technical discussion paper](A_STATE_TECHNICAL_REPORT.md), [10-slide program pitch](PITCH_DECK_THROWN_TO_THE_WOLVES_EPICENTERU.md), and [draft data-collection protocol](DATA_COLLECTION_PROTOCOL.md) for the research question, current evidence, and approval boundaries.

**Research handoff:** [Faculty discussion and evidence checklist](RESEARCH_HANDOFF_CHECKLIST.md).

**Quick links:** [Research brief](RESEARCH_BRIEF.md) · [Local demo runbook](DEMO_RUNBOOK.md) · [GitHub Pages demo](https://susantagautam55-cyber.github.io/Rakshak.AI/)

## Repository map

- [Roadmap](ROADMAP.md) and [pilot exit criteria](PILOT_EXIT_CRITERIA.md)
- [System architecture proposal](ARCHITECTURE.md) (target design; pending review)
- [Access-control matrix](ACCESS_CONTROL_MATRIX.md) (proposed healthcare permissions; pending implementation)
- [Identity-provider evaluation](IDENTITY_PROVIDER_EVALUATION.md) (candidate comparison; no provider selected)
- [Safety contract](SAFETY_CONTRACT.md) and [data-collection protocol](DATA_COLLECTION_PROTOCOL.md)
- [Blank healthcare POV hub](experiments/accident-detection/frontend/healthcare-hub.html)
- [Canonical healthcare ecosystem modules](experiments/healthcare-ecosystem/README.md)
- [Emergency Core synthetic experiment](experiments/emergency-core/README.md)
- [Accident-detection sensor simulation](experiments/accident-detection/frontend/index.html)
- [AI evaluation and safety boundary plan](experiments/accident-detection/AI_EVALUATION_PLAN.md)

## Emergency Core: synthetic incident storage

The separate [Emergency Core experiment](experiments/emergency-core/) uses a Kafka backbone and a deterministic, human-reviewed incident lifecycle. A PostgreSQL schema and transaction adapter support synthetic incident history, replay and duplicate handling. The adapter is not yet connected to the Kafka worker. See the [storage notes](experiments/emergency-core/storage/README.md) for scope and integration tests.

This is a simulation only: no real patient data, live emergency notifications, or automated dispatch. PostgreSQL integration tests run in GitHub Actions; passing them does not establish real-world safety or readiness.

## Healthcare ecosystem: backend foundation and interface previews

The canonical healthcare code is in [`experiments/healthcare-ecosystem/`](experiments/healthcare-ecosystem/README.md). Its backend contains a synthetic-data persistence foundation: PostgreSQL schema migrations, transactional blood-request submission and transitions, patient history, coordinator queues, hospital read models, membership authorization, identity-context resolution and an outbox. The separate security bootstrap defines restricted database roles, column grants and row-level security policies. The implementation and its limits are documented in the [backend README](experiments/healthcare-ecosystem/backend/README.md).

The healthcare interface remains a preview. Patient, doctor, hospital, pharmacy, blood-coordination and responder pages use fictional records and browser-local or in-memory state; they are not authenticated workspaces and are not connected to the protected backend routes. The authenticated route adapter and patient/staff route factories are deliberately unmounted while the real session-verification and browser-security layers remain unfinished. The [database mapping](experiments/healthcare-ecosystem/DATABASE_MAPPING.md), [database boundaries](experiments/healthcare-ecosystem/DATABASE_BOUNDARIES.md), [data classification](experiments/healthcare-ecosystem/DATA_CLASSIFICATION.md) and [database security model](experiments/healthcare-ecosystem/DATABASE_SECURITY_MODEL.md) describe the target separation; they do not mean every mapped database or feature is already deployed.

PR [#129](https://github.com/susantagautam55-cyber/Rakshak.AI/pull/129) separately proposes appointment and blood-request interface workflows using tab-scoped browser storage. It remains open and unmerged. It is a separate preview change, not the authoritative persistence or authorization architecture.

The older standalone four-role Express + SQLite demo under [`experiments/health-ecosystem/`](experiments/health-ecosystem/README.md) is retained as a frozen reference demo. It is not the target architecture and should not be extended; its fictional accounts and local SQLite database are not part of the approved research scope.

## Current vehicle-impact simulation flow

```mermaid
flowchart LR
  Visitor[Visitor] --> Site[Root concept website<br/>GitHub Pages]
  Visitor --> Demo[Local accident-detection demo]
  subgraph SnapshotPath[Single-snapshot demo]
    Demo --> Monitor[Explicitly started<br/>synthetic monitor]
    Monitor --> Countdown[10-second countdown<br/>cancel or analyze now]
    Countdown -->|one simulated reading| SnapshotAPI[POST /analyze]
    SnapshotAPI --> SnapshotValidation[Versioned schema validation<br/>simulated input only]
    SnapshotValidation --> Rules[Deterministic local rules]
    SnapshotValidation -->|optional, 15-second timeout| Gemini[Gemini analysis]
    Gemini -->|valid structured result| Review[Manual-review result]
    Gemini -->|failure or invalid output| Rules
    Rules --> Review
  end
  subgraph SequencePath[Separate synthetic sequence experiment]
    Generator[Seeded sequence generator] --> Replay[Trace replay and plots]
    Replay -->|explicit user action| SequenceAPI[POST /analyze-sequence]
    SequenceAPI --> SequenceValidation[Strict simulated-sequence validation]
    SequenceValidation --> Features[Temporal feature extraction]
    Features --> PatternRules[Local pattern heuristic<br/>no Gemini]
    PatternRules --> Pattern[Pattern label only<br/>no severity]
  end
  Review --> NoDispatch[No notifications or dispatch]
  Pattern --> NoDispatch
```

The concept site and demo share the connected-care vision, but are not integrated services. The synthetic monitor never reads hardware; snapshot analysis is requested only after a user starts a scenario and lets the countdown finish or selects **Run demo analysis now**. Sequence pattern analysis is a separate explicit action in the replay page; neither path uses real sensor data or dispatches.

## Live website

The public-facing concept site and fictional refill-request walkthrough are published at <https://susantagautam55-cyber.github.io/Rakshak.AI/>.

## First technical experiment: sensor simulation

Accident detection is the project's first technical experiment. The local demo uses simulated impact, speed, and tilt readings to compare four scenarios: collision-like impact, hard braking, a dropped sensor, and a pothole-like bump. It is an educational prototype, not a validated detector.

The demonstration is structurally separated under [`experiments/accident-detection/`](experiments/accident-detection/): the browser walkthrough is in its `frontend/` directory and the analysis backend is in `backend/`. Run both locally to try the timed, cancellable simulation; neither sends notifications or contacts emergency services.

The backend validates a versioned sensor-reading schema and rejects readings not explicitly marked simulated. A fixed regression set covers 25 synthetic negatives across hard braking, potholes, sensor drops, phone drops, and speed bumps. The current heuristic marks 4/25 (16%) as HIGH, and recommends manual review for 18/25 (72%). Those are results on hand-authored fixtures—not real-world performance estimates—and the HIGH cases are intentionally visible rather than tuned away. See the [pilot exit criteria](PILOT_EXIT_CRITERIA.md).

### Run the backend and tests

Requires Node.js 18 or newer.

```sh
cd experiments/accident-detection/backend
npm ci
npm audit --audit-level=moderate
npm test
npm run check:safety
npm run simulate
npm run simulate -- sensorDrop
npm run simulate:sequences -- potholeBraking
npm run inspect:sequences -- stagedImpact
npm run benchmark:sequence
npm run validate
cp .env.example .env
npm start
```

`npm run simulate:sequences` prints six deterministic, synthetic 10-second traces at 10 Hz; pass a scenario name such as `potholeBraking` to print one. `npm run inspect:sequences` prints descriptive trace summaries only. The separate local `POST /analyze-sequence` endpoint and replay button report heuristic pattern labels for synthetic fixtures, never severity or dispatch. It accepts only strict generated-sequence metadata, 10–50 Hz, 1–30 seconds, and explicitly simulated samples; its 256 KB body limit fits the maximum generated trace. These sequences and randomized variations are not real-sensor performance evidence. See [`SEQUENCE_SIMULATOR.md`](experiments/accident-detection/backend/SEQUENCE_SIMULATOR.md) for assumptions and limitations.

`npm run benchmark:sequence` measures offline `analyzeSequence` timing on a generated 50 Hz / 30-second trace; it makes no network requests and reports environment-specific microbenchmark figures, not accuracy or device performance. There is no `benchmark:public` command or public-data false-positive result yet: dataset source, label, and reuse terms have not been verified for both road anomalies and physical phone drops. Do not treat generated profiles as public measurements.

The sequence replay page plots aligned acceleration, speed, and orientation traces, marks peak acceleration and the post-peak low-speed interval, and can temporarily queue up to eight generated traces in page memory if the local API is unavailable. The queue retries when connectivity returns and is cleared by a page reload; it does not use browser storage or accept public/participant data.

`npm run validate` prints the fixed negative-set metrics and one constructed collision challenge. It exits nonzero if the pinned synthetic regression baseline changes, so CI requires review of changes; the constructed challenge is not a recall estimate, and this is not a pilot-readiness or medically meaningful pass threshold. The backend tests also exercise seeded 3D mounting rotations and malformed sequence boundaries; these verify math and input handling, not hardware generalization.

The backend's browser-origin allowlist defaults to `http://localhost:8000,http://127.0.0.1:8000`; set `CORS_ALLOWED_ORIGINS` in `.env` to a comma-separated list when using another local frontend origin. This is a browser-origin restriction, not authentication or authorization.

Gemini is optional. Unless both `GEMINI_API_KEY` and `GEMINI_MODEL` are configured, the backend uses local demo rules. To try the Gemini analysis path, add a key and a currently available model name for your account to `.env`; API use may consume your account's quota. Gemini requests time out after 15 seconds, and timed-out, malformed, or unavailable model output falls back to local rules. Do not put keys in source control.

In another terminal, from the repository root, serve the frontend:

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000/experiments/accident-detection/frontend/>. The backend listens only on `127.0.0.1:3000` by default.
The browser walkthrough requires an explicit **Start simulated monitoring** action before event scenarios are enabled. It displays a synthetic signal only; it does not read hardware sensors or send periodic data to the backend. After activation, you can test the same collision, hard-braking, sensor-drop, and pothole scenarios used by the simulator. Real sensor monitoring belongs in a permissioned device service, not this browser demo.

### Safety boundary

The sensor thresholds and confidence values are unvalidated demonstrations; confidence is not a probability or a medical assessment. Gemini output is schema-checked but is not a safety authority. Every result is for manual review only. The backend has no SMS/WhatsApp integration and never dispatches, pages, or contacts anyone. The countdown and cancel control are part of the local demonstration only.

No real patient records, location lookups, medicine requests, providers, or emergency services are connected. This project is not for real-world emergency use. If you need help now, contact your local emergency services directly.

The executable invariants are in [`SAFETY_CONTRACT.md`](SAFETY_CONTRACT.md), with patterns and required API markers in [`safety-contract.json`](experiments/accident-detection/backend/safety-contract.json). See also the [sensor-test coverage table](SENSOR_TEST_COVERAGE.md), [hardware-interface draft](experiments/accident-detection/HARDWARE_INTERFACE.md), [regulatory questions](REGULATORY_NOTES.md), [pre-arrival faculty discussion brief](RESEARCH_BRIEF.md), [security reporting policy](SECURITY.md), and [contribution safety review](CONTRIBUTING.md).

### Workflows and automated checks

The workflows under `.github/workflows/` are synthetic-only and do not establish real-world safety, pilot readiness or faculty verification:

- `Backend simulation tests` (push and pull request): lockfile audit, backend tests, safety-contract scanner, sensor scenarios, sequence generation/inspection, and fixed 25-case negative-set metrics.
- `Synthetic healthcare directory` (push and pull request): canonical `healthcare-ecosystem` module tests and care-portal store tests.
- `Synthetic health ecosystem` (path-filtered push/PR for the frozen legacy demo): its smoke/config tests.
- `Synthetic emergency core` (PR path-filtered, plus manual dispatch): emergency-core unit tests and the local Kafka pipeline demo.
- `Synthetic PostgreSQL integration` and `Synthetic Kafka PostgreSQL redelivery` (push/PR path-filtered): disposable PostgreSQL/Kafka storage, consumer, review-queue and redelivery tests.
- `Deploy website to GitHub Pages` (push to `main` on site paths, plus manual dispatch): publishes the root concept pages (`index.html`, `safety.html`, `research.html`, `data-privacy.html`), shared root assets (`styles.css`, `app.js`, `favicon.svg`), the static UI under `experiments/accident-detection/frontend/`, and the runtime modules from `experiments/healthcare-ecosystem/`. It does not deploy any Node backend.

The public site is updated only after the Pages deployment completes. The static site includes a restrictive Content Security Policy meta tag; GitHub Pages does not let this repository configure arbitrary HTTP response headers.
## License

The project source is licensed under the [MIT License](LICENSE).
