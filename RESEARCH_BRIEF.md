# Faculty discussion proposal: vehicle-impact event review

**Status:** Early concept for discussion with a future faculty adviser during an upcoming Bachelor of Science in Computer Science. This is not an ethics review submission, approved protocol, safety case, or request to begin collecting data.

## Research question and draft abstract

**Question:** On appropriately licensed, labeled vehicle-motion sequences held out by trip, vehicle, or participant, does an optional Gemini second opinion improve false-alarm behavior over a deterministic local baseline without unacceptable loss of staged-event recall, latency, or cost?

Rakshak is currently an educational vehicle-impact simulation, not a crash detector. The prototype accepts only explicitly simulated inputs and has no physical sensor path, patient records, or external alerting. Its local rules currently mark 4 of 25 hand-authored synthetic negatives HIGH/CRITICAL and recommend manual review for 18 of 25. These fixtures are software regressions—not observations or estimates of real-world performance—and one constructed positive cannot establish recall. This proposal is to first identify an appropriately licensed public dataset with a faculty adviser, establish a deterministic baseline with group-wise held-out evaluation, and only then consider a Gemini comparison on permitted, non-sensitive traces. Report false alarms using a defensible exposure denominator, staged-profile recall, manual-review workload, failures, median and 95th-percentile latency, token usage, and estimated API cost. No live dispatch, clinical use, or claim of crash-detection effectiveness is proposed.

## What exists today

- The backend uses version-1 readings marked `is_simulated: true`; real readings are rejected.
- A separate `POST /analyze-sequence` accepts strictly validated, explicitly simulated sequences and returns temporal pattern labels only. It does not call Gemini, assign severity, or dispatch.
- The replay page can send a generated trace to that endpoint only after an explicit user action.
- The fixed suite contains 25 synthetic negatives across hard braking, potholes, sensor drops, phone drops, and speed bumps.
- The sequence classifier is regression-tested on six constructed profiles and 600 randomized seed/rate/duration variations; this measures consistency with the generator, not real-world accuracy.
- The current rules produce 4/25 HIGH/CRITICAL results (16%) and 18/25 manual-review recommendations (72%) on that fixture set.
- The only positive is one constructed collision-like fixture; there is no independent positive set, sensitivity estimate, validated sensor path, or field evidence.
- The browser demo uses synthetic values, a cancellable countdown, optional Gemini analysis with a timeout, and local-rule fallback. It never dispatches or contacts anyone.

These are software regression observations only. They are not measurements of people, vehicles, devices, or actual incident performance.

## System flow

The prototype has two deliberately separate analysis paths:

```mermaid
flowchart LR
  subgraph Snapshot[Single-snapshot demo]
    Monitor[Explicit synthetic monitor] --> Countdown[Cancelable countdown]
    Countdown -->|one simulated reading| SnapshotAPI[POST /analyze]
    SnapshotAPI --> SnapshotValidation[Versioned simulated-input validation]
    SnapshotValidation --> Rules[Local rules]
    SnapshotValidation -->|optional Gemini, 15 s timeout| Gemini[Structured JSON response]
    Gemini -->|valid| ManualReview[Manual-review-only result]
    Gemini -->|failure| Rules
    Rules --> ManualReview
  end
  subgraph Sequence[Sequence research experiment]
    Generator[Seeded synthetic sequence] --> Replay[Replay plots]
    Replay -->|explicit action| SequenceAPI[POST /analyze-sequence]
    SequenceAPI --> Validation[Strict simulated schema validation]
    Validation --> Features[Peak, speed, stillness, orientation features]
    Features --> Heuristic[Local pattern heuristic]
    Heuristic --> Pattern[Pattern label only<br/>no severity or Gemini]
  end
  ManualReview --> NoDispatch[No persistence, notifications, or dispatch]
  Pattern --> NoDispatch
```

Gemini currently applies only to the single-snapshot endpoint; the sequence comparison does not call an LLM.

## Scope and staged plan

Focus on **vehicle impacts** because that is the existing simulator's domain; do not combine this project with fall detection. The first comparator is local deterministic rules. A small ML baseline is optional only if an adviser determines the dataset size, labels, and evaluation split justify it. Gemini is a later second-opinion experiment, not the primary detector. It must not suppress a local candidate for human review; if it is slow or unavailable, the result must remain visible for human review, never silently clear the event. This is a research policy to evaluate, not a claim that the current product implements a full triage workflow.

| Period | Work |
|---|---|
| Months 1–3 after adviser engagement | Check public dataset reuse terms and sensor fit; build a source-specific adapter and replay harness; establish rules baseline; split by trip/vehicle/person, not random overlapping windows. |
| Months 4–5 | If data and approvals permit, compare Gemini on the same permitted held-out traces; record outcome counts, failures, latency, token use, and estimated cost. |
| Months 6–7 | Prepare a reproducible write-up and faculty discussion/demo; seek a written decision from the responsible research ethics committee or authority, and any required institutional and site permissions, before proposing any participant study. |

Freeze dataset exclusions, labels, split strategy, metric denominators, and pass/fail criteria before inspecting held-out results. Do not call false alarms "per day" unless the data provides an appropriate exposure-time denominator. Report uncertainty and sample counts; do not use synthetic data in public/field performance metrics.

## Data and approval plan

First ask an adviser to identify a public dataset with clear reuse terms and relevant time-series motion sensors and labels. Inspect documentation, license, sampling, annotation, and unit of observation before importing it. NHTSA crash-test engineering data may provide context but may not represent everyday phone-mounted driving traces; do not assume interchangeability or claim a performance comparison without an explicit method.

Do not recruit participants or record commutes yet. Ask the faculty adviser and the institution's research ethics office or committee which review route applies and what written approval, clearance, or other permissions are required before recruitment or data collection. The [draft data-collection protocol](DATA_COLLECTION_PROTOCOL.md) outlines a staged, non-crash plan for discussion; it is not authorization. Any approved later protocol should begin with safe, non-crash bench scenarios; use explicit opt-in consent; minimize collected fields (no GPS, audio, video, names, or accounts by default); prefer local processing; and specify access, retention, deletion, and incident handling. Keep any future field data out of the current simulated-only API. Do not send participant or sensitive traces to Gemini or another external service without the required ethics, institutional, privacy, security, and participant permissions.

## Questions for a faculty adviser

- Which public data source has the right sensor modality, labels, license, and trip/person metadata for a group-wise split?
- Are crash-test engineering measurements suitable for the proposed question, or should the project focus on another labeled motion dataset?
- Is a controlled, stationary non-crash study appropriate later, and which research ethics review and permissions are required first?
- What baseline, comparator, sample size, uncertainty method, and pre-registered acceptance criteria are defensible?
- What would count as a missed staged challenge versus a benign confounder, and who independently labels them?
- What maximum external API budget and latency are acceptable for a Gemini-only comparison?
- What data fields, consent wording, access, retention, and deletion would the institution require?

## Current stop/go status

The provisional gates in [`PILOT_EXIT_CRITERIA.md`](PILOT_EXIT_CRITERIA.md) currently fail the synthetic-negative HIGH/CRITICAL target (4/25). They are proposed research gates, not medically validated acceptance limits. A passing synthetic suite, staged challenge set, or class project would still not establish real-world safety or authorize a pilot. Keep the existing safety boundary in [`SAFETY_CONTRACT.md`](SAFETY_CONTRACT.md): simulated input only, human review only, no emergency dispatch. The broader care-network vision is preserved in [`ROADMAP.md`](ROADMAP.md).

After the current sequence experiment, freeze feature development pending faculty review. Limit work to correctness, reproducibility, safety, and documentation; do not add live sensing, accounts, persistence, dispatch, or data collection without the applicable institutional review.
