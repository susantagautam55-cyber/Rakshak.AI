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

## Reproduce

From `experiments/accident-detection/backend/`, run `npm test` and `npm run validate`. The CI job prints the current metrics by category. Changes to thresholds, fixtures, or expected outputs require human review. See [`PILOT_EXIT_CRITERIA.md`](PILOT_EXIT_CRITERIA.md) for what evidence remains necessary before a pilot.
