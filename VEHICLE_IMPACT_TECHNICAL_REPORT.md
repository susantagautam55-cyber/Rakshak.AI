---
title: "Rakshak.AI: A Safe, Reproducible Vehicle-Impact Research Prototype"
subtitle: "Technical discussion paper for future academic review"
date: "2026-12-15"
---

# Page 1 — Executive summary and research question

## Status

This paper describes an educational software prototype and its current synthetic-only evidence. It is not a validated crash detector, medical device, emergency service, ethics review submission, approved protocol, or authorization to collect data.

## Research question

Can a transparent, deterministic temporal baseline distinguish constructed vehicle-impact-like sequences from benign motion patterns, and can it be evaluated fairly against a later, permitted public dataset before any institutional data collection is considered?

The current implementation is not yet able to answer the real-world part of that question. It has six fixed, hand-authored sequence profiles and 600 deterministic seed/rate/duration perturbations. Those tests ask whether software output remains consistent with the generator. They do not represent independent observations, a population, or the variability of physical phones and vehicles. No public sensor dataset has been imported, and no real-hardware false-positive rate is available.

## Current result in one paragraph

The sequence pipeline now converts device-frame acceleration into a common orientation frame using supplied Euler angles, removes a first-second component-wise baseline, and derives peak dynamic acceleration and jerk. It combines those features with speed change, low-speed time after the peak, and relative orientation change. The sequence endpoint remains restricted to versioned, explicitly simulated data and returns descriptive pattern labels only. The visual replay marks peak acceleration and any post-peak interval at or below 5 km/h. A retry queue can hold up to eight generated traces in page memory and retry them on the browser's `online` event; it does not persist data. Existing tests verify six constructed profile labels, 600 generator variations, and 360 randomized 3D mounting rotations. One local 50 Hz / 30-second microbenchmark measured 1.1918 ms median and 3.5915 ms p95, which says nothing about accuracy or device performance.

## Scope choice

This project is scoped to vehicle-motion research, not falls or care delivery. The broad connected-care vision remains on the project roadmap, while live sensors, patient records, hospital/provider integrations, and emergency dispatch remain out of scope. The intended near-term product is a reproducible research harness and faculty discussion package.

\newpage

# Page 2 — System architecture and safety boundary

## Two separate analysis paths

The prototype has a snapshot demonstration and a sequence experiment. Neither is connected to external services.

```mermaid
flowchart LR
  subgraph Snapshot["Single-reading demonstration"]
    UI["Explicit synthetic event"] --> Count["Cancelable countdown"]
    Count --> API["POST /analyze"]
    API --> Check["Simulated snapshot validation"]
    Check --> Rules["Local rules"]
    Check --> Gemini["Optional structured Gemini response"]
    Gemini --> Review["Manual-review-only result"]
    Rules --> Review
  end
  subgraph Sequence["Synthetic temporal experiment"]
    Gen["Seeded synthetic sequence"] --> Replay["Trace replay and SVG plots"]
    Replay --> Queue["Optional in-memory retry queue"]
    Queue --> SeqAPI["POST /analyze-sequence"]
    SeqAPI --> SeqCheck["Strict generated-sequence validation"]
    SeqCheck --> Features["World-frame features and temporal summaries"]
    Features --> Pattern["Pattern label only"]
  end
  Review --> Safe["No dispatch, notifications, or persistence"]
  Pattern --> Safe
```

The sequence endpoint does not call Gemini, assign severity, or contact anyone. It accepts only the version-1 `rakshak.synthetic-sensor-sequence` schema, exact generated-profile metadata, finite bounded samples, `is_simulated: true`, and supported rates/durations. The HTTP route uses a 256 KB body limit and a rate limit. Public and participant traces are not accepted.

## Queue behavior

An explicit user click initiates analysis. If the local API cannot be reached, the selected generated trace may remain in an eight-entry in-memory queue. The queue checks the generated-profile metadata and sample shape, retries when the browser reports connectivity, and shows whether a result was received. It never writes to localStorage or IndexedDB; reloading the page discards queued traces. An API rejection does not become a success-shaped result.

## Enforced safety rules

- Both APIs require explicit simulated input; the sequence route rejects real or malformed traces.
- Sequence output describes resemblance to a constructed pattern; it is not a crash, injury, severity, or dispatch determination.
- No location, patient identity, audio, video, account, provider, or dispatch data is connected.
- Gemini is optional on the snapshot path only; its output is untrusted and falls back to local rules.
- The browser does not access physical device-sensor APIs.

The machine-readable safety contract is checked by tests and `npm run check:safety`. Static checks are guardrails, not proof of system safety.

\newpage

# Page 3 — Sequence feature method

## Input and assumptions

Each generated sample contains `time_ms`, three acceleration axes in m/s², simulated speed in km/h, and Euler roll/pitch/yaw angles in degrees. The generator produces acceleration in an invented device frame and adds seeded Gaussian noise. It does not model a validated phone sensor, vehicle, mount, crash, or human event.

## Orientation-aware acceleration summary

For orientation matrix \(R_i\) and device-frame acceleration \(a_i\), the implementation uses \(R_i^\mathsf{T} a_i\) as the common-frame vector. A component-wise median of the first second is used as acceleration baseline \(b\). Dynamic acceleration is \(d_i = R_i^\mathsf{T} a_i - b\). The reported peak is \(\max_i \lVert d_i \rVert_2\), and the peak jerk is \(\max_i \lVert d_i-d_{i-1}\rVert_2 / \Delta t_i\). Both magnitude and vector-difference norm are invariant to a fixed rotation when the orientation convention is correct. Relative orientation is measured against the first sample's orientation; persistent change is the median relative rotation angle over the final two seconds. This avoids Euler-angle component medians, which are not invariant under arbitrary 3D mounting rotations.

This baseline subtraction can remove a gravity-like offset when a trace begins in a quiet state. It is not a complete gravity estimator. A moving first second, inaccurate orientation, changing mount, unknown device/world frame convention, sensor bias, or sensor-fusion drift may create errors. Tests add a constructed device-frame gravity vector and sweep 360 seeded random mounting rotations across three profiles, checking class labels and scalar features; these are mathematical invariance regressions, not hardware validation.

Relative orientation uses the angle of the rotation between the first-second baseline and each sample, computed from the relative rotation matrix. The classifier combines peak dynamic acceleration, speed drop, the fraction of samples after the peak at or below 5 km/h, peak orientation excursion, and persistent orientation change. Thresholds were selected against six authored patterns and should not be interpreted as learned or physically validated decision boundaries.

## Classification contract

The six generator profiles are steady movement, hard braking, pothole, pothole plus braking, phone drop, and a staged-impact challenge. The expected pattern names describe only those fixtures. Short traces under eight seconds are labeled `insufficient_context`. The interface and API explicitly state that the labels are synthetic-only. No event severity, recall estimate, or automated action is produced by this sequence path.

\newpage

# Page 4 — Reproducible evidence and limitations

## Synthetic regression observations

| Evaluation | Result | What it means |
|---|---:|---|
| Authored sequence profiles | 6/6 expected pattern labels | Generator/classifier regression only |
| Random seed, sample-rate, and duration variations | 600/600 expected pattern outputs | Consistency over generator perturbations; not independent data |
| Randomized 3D mounting rotations | 360/360 expected labels and invariant features | Mathematical invariance check; not hardware validation |
| Snapshot negative fixtures | 4/25 HIGH/CRITICAL (16%); 18/25 manual review (72%) | Known hand-authored negatives; not false-positive estimates |
| Snapshot challenge positive | 1 constructed positive | Does not estimate recall |
| Sequence size boundary | 1,500 samples at 50 Hz for 30 s | Request-size/schema coverage only |
| Offline retry queue | Max 8 generated traces held in RAM | Unit-tested behavior; not durable storage |

The four snapshot HIGH/CRITICAL negatives are retained visibly in the regression suite. The sequence classifier is a separate temporal heuristic and does not erase those snapshot false positives.

## Local speed measurement

Command: `npm run benchmark:sequence`. On Node.js v26.13.0, a 50 Hz / 30-second / 1,500-sample staged-impact synthetic trace was evaluated for 200 calls after 20 warmups.

| Measurement | Observed value |
|---|---:|
| Median | 1.1918 ms |
| 95th percentile | 3.5915 ms |
| Mean | 1.6108 ms |
| Maximum | 10.3630 ms |
| Process heap delta over batch | 6,019,240 bytes |

This is one isolated local run after orientation conversion, baseline subtraction, and jerk calculation. The heap delta includes runtime and garbage-collection noise and is not per-call allocation. Results vary by machine, Node runtime, and load. It is not evidence of device performance, latency under production load, or classification accuracy.

## Missing evidence

There is no held-out trip/person/vehicle evaluation, no independently labeled real crash or non-crash set, no false alarms per driving hour/day, no measured real-world recall, and no live Gemini comparison for sequence data. Tests of mocked Gemini output establish fallback behavior only. None of the synthetic counts should be published as a performance claim.

\newpage

# Page 5 — Public data and experimental method

## Public dataset status

No public dataset adapter, `benchmark:public` command, or real-hardware false-positive rate is included in this release. A dataset must first be verified for source, reuse license, sensor modality and units, sample rate, label semantics, participant/trip identifiers, and the denominator needed for false alarms per exposure time. The available repository-search results and network environment did not provide verifiable CSV sources for both road anomalies and physical phone drops with those properties.

A fall-while-carrying-a-phone dataset is not a phone-drop dataset. A phone-drop profile generated by this repository is not a public measurement. Combining either with road data under a synthetic label would create a misleading benchmark. The current simulated-only endpoint therefore remains unchanged; any real-data path must be a separate, source-specific offline adapter with its own provenance and validation.

## Proposed evaluation once a dataset is approved

1. Freeze dataset version, license, labels, exclusions, unit conversions, and sensor axes from the source documentation.
2. Keep raw source rows and converted traces separately; record dataset name, version, file hash, source row/sample IDs, and conversion parameters without adding identifiers not present in the source.
3. Use a distinct public-data format with `is_simulated: false`; never submit public traces to the simulation-only route.
4. Split by trip, vehicle, or person so overlapping windows from one source unit cannot appear in both train and test.
5. Report sample counts, positive/negative definitions, missingness, uncertainty, false positives per hour only when exposure time is known, and staged-event recall only when labels support it.
6. Preserve a blinded held-out set until source-specific adapter and decision thresholds are fixed.

## Future data collection

Any research involving people or collection of participant data requires faculty supervision and the research ethics review, written approval or clearance, and site permissions applicable to the study before recruitment or collection. The current protocol draft proposes stationary bench characterization first and permits no staged crash, unsafe driving, driver phone interaction, GPS, audio, or video. It is not authorization. Public-data work should precede any proposal for research involving human participants and cannot itself establish safety.

\newpage

# Page 6 — Conclusions and faculty discussion

## Conclusion

Rakshak now has a reproducible synthetic sequence harness with clearer orientation handling, jerk summaries, temporal visualization, bounded in-memory retries, schema/fuzz boundary tests, and an honest local performance measurement. This is a more inspectable research prototype, not a validated vehicle-impact detector. Its most important result is currently the boundary between what the software verifies and what it does not know.

## Decisions requested from an adviser

- Which appropriately licensed road-motion dataset, if any, has relevant CSV sensor traces and group identifiers?
- Is there a distinct public phone-drop dataset with actual phone IMU traces and suitable labels, or should the phone-drop class remain a bench-only future study?
- What scientific question and event definitions are supported by the chosen labels?
- Which metrics and uncertainty estimates are defensible for the available sample size and exposure duration?
- What research ethics review, consent, data-retention, and sharing requirements apply before any study involving participants?
- Should this prototype stay a descriptive research tool, or is a faculty-approved baseline comparison appropriate?

## Reproducibility

From `experiments/accident-detection/backend/`, run:

```sh
npm test
npm run check:safety
npm run simulate:sequences
npm run inspect:sequences
npm run benchmark:sequence
npm run validate
```

The benchmark output and test coverage table are recorded in [`SENSOR_TEST_COVERAGE.md`](SENSOR_TEST_COVERAGE.md). The safety boundary is in [`SAFETY_CONTRACT.md`](SAFETY_CONTRACT.md); protocol assumptions are in [`DATA_COLLECTION_PROTOCOL.md`](DATA_COLLECTION_PROTOCOL.md). These files document a student prototype for discussion, not permission to deploy or collect data.
