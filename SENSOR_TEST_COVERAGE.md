# Sensor-test coverage

This table documents the current version-1 input contract and fixed synthetic regression suite. It is not a real-world validation report.

## Input validation bounds

| Input | Accepted shape/range | Rejected examples |
|---|---|---|
| `schema_version` | Exactly `1` | Missing or unknown version |
| `is_simulated` | Exactly `true` | `false` or omitted |
| `timestamp` | ISO 8601 date-time with timezone | Invalid date or timezone-less string |
| `source_id` | 1-100 characters from `A-Z a-z 0-9 . _ : -` | Empty, long, or arbitrary text |
| Acceleration vector | Only finite `x`, `y`, `z`; each -500 to 500 m/s² | Missing axis, extra axis, array, NaN, infinity, or out-of-range value |
| Derived impact magnitude | 0-100 g | Greater than 100 g |
| Previous/current speed | 0-350 km/h | Negative, non-finite, or above 350 |
| Tilt | 0-180 degrees | Negative, non-finite, or above 180 |

Unexpected top-level fields (including location or patient fields) are rejected.

## Local rule coverage

The rules are applied in this order; thresholds are unvalidated demonstration values:

| Condition | Expected severity | Suggested action |
|---|---|---|
| Vehicle stationary (both speeds ≤5 km/h) and impact ≥8 g | `REVIEW` | `MANUAL_REVIEW` |
| Impact ≥12 g, speed drop ≥25 km/h, and tilt ≥45° | `CRITICAL` | `MANUAL_REVIEW` |
| Impact ≥10 g and speed drop ≥20 km/h | `HIGH` | `MANUAL_REVIEW` |
| Impact ≥8 g and speed drop ≥15 km/h | `HIGH` | `MANUAL_REVIEW` |
| Impact ≥5 g or tilt ≥45° | `REVIEW` | `MANUAL_REVIEW` |
| Otherwise | `LOW` | `NO_AUTOMATED_ACTION` |

Earlier rules take precedence. `HIGH` and `CRITICAL` on the negative fixture set count as high-severity false positives for this regression report.

## Fixed negative fixture set v1

The fixtures are hand-authored and deliberately include difficult combinations. Each row represents five deterministic cases.

| Negative category | Cases | Current HIGH/CRITICAL | Current manual review | Notes |
|---|---:|---:|---:|---|
| Hard braking | 5 | 0/5 | 0/5 | Includes high speed drop without high impact |
| Pothole | 5 | 1/5 | 4/5 | Combined pothole impact and braking is currently HIGH |
| Sensor drop | 5 | 0/5 | 5/5 | Stationary impact is consistently routed to manual review |
| Phone drop | 5 | 1/5 | 5/5 | Phone impact combined with braking is currently HIGH |
| Speed bump | 5 | 2/5 | 4/5 | Sharp/high-speed bumps are currently HIGH |
| **Total** | **25** | **4/25 (16%)** | **18/25 (72%)** | Synthetic regression metrics only |

The known HIGH fixtures are `pothole-braking-combined`, `phone-drop-braking`, `speed-bump-sharp`, and `speed-bump-high-speed`. They remain visible regression cases; do not remove or tune them away to improve the report.

## Demonstration positive case

| Fixture | Expected local-rule output | Action |
|---|---|---|
| Collision-like synthetic scenario | `CRITICAL` | `MANUAL_REVIEW` |

This single constructed positive example does not measure sensitivity.

## Synthetic sequence pattern checks (not detector metrics)

The separate sequence path validates `sequence_format: "rakshak.synthetic-sensor-sequence"`, `format_version: 1`, fixed generated-profile metadata, `is_simulated: true`, exact sample timing, finite bounded sensor fields, and 10–50 Hz / 1–30 second dimensions. `POST /analyze-sequence` is separately rate-limited, capped at 256 KB, never calls Gemini, and returns `automatedDispatch: false`, `notificationSent: false`, and `dataPersisted: false`.

| Synthetic check | Cases | Result | Interpretation |
|---|---:|---|---|
| Fixed generated profiles | 6 | Each maps to its expected heuristic pattern label | Consistency with six constructed examples only |
| Seed/rate/duration perturbations | 600 (100 per profile) | Expected label for 8–30 s windows; `insufficient_context` below 8 s | Deterministic stress regression, not independent data or generalization evidence |
| Orientation and baseline features | Staged-impact trace with a device-frame gravity vector and a fixed mounting-yaw rotation | Peak acceleration and jerk remain stable after world-frame rotation and baseline subtraction | Constructed math regression only; not a sensor-fusion validation |
| Randomized 3D mounting invariance | 360 fixed-seed roll/pitch/yaw rotations across stagedImpact, potholeBraking, and phoneDrop | Expected pattern, peak acceleration, jerk, and persistent orientation features remain stable | Mathematical transformation test only; not hardware validation |
| Fuzz and yaw wraparound | Duplicate/decreasing timestamps, NaN/Infinity, 179° to -179° yaw | Invalid samples rejected; relative yaw change remains near 2° | Input-boundary behavior only |
| Maximum sequence request | 1,500 samples (50 Hz × 30 s) | Accepted under 256 KB | Schema/body-limit coverage only |
| Non-simulated, malformed, or oversized requests | Route test cases | Rejected with HTTP 400 or 413 | Input-boundary behavior only |
| Offline retry queue | Generated traces only | In-memory, max 8; replayed on `online`; rejects non-simulated payloads | Browser behavior test only; no durable storage |

Pattern names such as `staged_impact_like_pattern` describe resemblance to invented generator profiles. They are not crash classifications, severity judgments, false-positive rates, recall, or evidence that random seeds represent real-world variation.

## Offline rule-engine microbenchmark

Command: `npm run benchmark:sequence` in the backend directory. This uses a locally generated staged-impact trace at 50 Hz for 30 seconds (1,500 samples), performs 20 warmups and 200 measured calls to `analyzeSequence`, and makes no network requests.

| Environment / measurement | Result |
|---|---:|
| Node.js runtime | v26.13.0 |
| Median analysis latency | 1.1918 ms |
| 95th percentile latency | 3.5915 ms |
| Mean latency | 1.6108 ms |
| Maximum observed latency | 10.3630 ms |
| Process heap delta over the measured batch | 6,019,240 bytes |

This is one isolated local synthetic microbenchmark run after world-frame rotation, baseline subtraction, and jerk calculation. It is not a production or device guarantee. Heap delta includes runtime/GC noise and is not per-call allocation. Timing varies by machine and load; rerun the command to reproduce on another environment. It says nothing about classification accuracy.

## Public-dataset evaluation status

No public dataset adapter, public-data `benchmark:public` command, or real-hardware false-positive rate is reported. The available repository-search results and this execution environment did not provide verifiable, well-documented CSV sources for both road anomalies and physical phone drops, with sensor fields, labels, and reuse terms suitable for this exact evaluation. A fall-while-carrying-a-phone dataset is not a phone-drop dataset, and generated `phoneDrop` profiles are not public measurements. Do not treat either as a substitute. Keep the synthetic-only API strict; add a separate, source-specific offline adapter only after the datasets and their licenses/label semantics are verified.

## Rules versus Gemini

No live Rules-versus-Gemini benchmark has been run. The existing Gemini tests use mocked timeouts and mocked/malformed responses; they establish fallback behavior, not model latency, schema-pass rate, severity agreement, accuracy, or API cost. The sequence endpoint does not call Gemini. A live comparison should wait for explicit quota/budget approval, an adviser-reviewed evaluation design, and permitted non-sensitive inputs; do not report synthetic mock results as an LLM benchmark.

## Reproduce

From `experiments/accident-detection/backend/`, run `npm test`, `npm run check:safety`, `npm run simulate:sequences`, `npm run inspect:sequences`, and `npm run validate`. CI runs these checks. Changes to thresholds, fixtures, or expected outputs require human review. See [`PILOT_EXIT_CRITERIA.md`](PILOT_EXIT_CRITERIA.md) for what evidence remains necessary before a pilot.
