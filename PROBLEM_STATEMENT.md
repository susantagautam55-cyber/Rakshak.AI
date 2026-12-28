# Problem statement: vehicle-impact event review

**Current scope:** educational research into simulated vehicle-motion signals. This is not a crash detector, medical device, emergency service, or pilot.

## Problem

Motion sensors can record brief impacts during ordinary events such as potholes, speed bumps, hard braking, and a phone being dropped. A simple threshold can confuse these benign events with a vehicle impact. A model that suppresses too many candidates could also miss a serious event. The current Rakshak prototype makes that trade-off visible but has only hand-authored synthetic examples, so its outputs do not establish real-world performance.

## Research question

On appropriately licensed, labeled vehicle-motion sequences held out by trip, vehicle, or participant, does an optional Gemini second-opinion stage improve false-alarm behavior over a deterministic local baseline without unacceptable loss of staged-event recall, latency, or cost?

## Scope and non-goals

- Study vehicle-impact patterns and benign driving/handling confounders. Do not mix in fall detection.
- Compare a deterministic rules baseline first. Evaluate a small learned model only if an adviser finds the dataset size, labels, and split design support it.
- Consider Gemini only as a secondary comparison on approved, non-sensitive data. It must not be required for offline operation or allowed to suppress a candidate the local baseline sends to human review.
- Exclude live alerts, dispatch, patient records, provider matching, GPS collection, and claims that the system can detect actual crashes.
- Keep the present version-1 API simulated-only. Sequence fixtures use a separate synthetic format and are not field data.

## Measures and evidence

For each fixed evaluation split, report the confusion counts and uncertainty alongside:

- Recall on independently labeled staged challenge profiles.
- False alarms per recorded device-hour or trip, when the source data provides a defensible exposure denominator; otherwise report false-positive counts/rates per labeled window and do not call them per-day rates.
- Human-review volume, including ambiguous and failed-analysis cases.
- End-to-end and model-stage latency (median and 95th percentile).
- Gemini request count, token usage when available, and estimated API cost using the price in effect on the run date.

Split by trip, vehicle, or participant—not by overlapping windows from the same recording. Freeze scenario labels, exclusions, split rules, and pass/fail criteria before examining the held-out results. Synthetic sequences are software tests only and must not be mixed into public/field-data performance metrics.

## Research ethics and participant-data boundary

First ask a faculty adviser to help identify an appropriately licensed public dataset whose modality and labels fit the question. Crash-test engineering measurements may provide useful context but may not represent ordinary phone-mounted driving traces; inspect each dataset's documentation, license, sampling, labels, and unit of observation before building an adapter or claiming comparability.

Do not recruit participants or record commutes yet. Before any research involving people or their identifiable data, ask the responsible institution and research ethics committee or authority which review route applies and obtain all required written approvals or clearances. A later protocol should start with safe, non-crash bench scenarios; use explicit opt-in consent; minimize data (no GPS, audio, video, names, or accounts by default); prefer local processing; set retention, access, and deletion rules; and separate training from held-out evaluation. No participant trace should be sent to Gemini without the required ethics, institutional, privacy, security, and participant permissions.

## Current evidence

The existing baseline marks 4 of 25 hand-authored synthetic negatives HIGH/CRITICAL (16%) and recommends manual review for 18 of 25 (72%). One constructed collision-like fixture is not a recall estimate. There are no public-dataset results, field traces, validated operating thresholds, or approved study protocol yet.

See [`RESEARCH_BRIEF.md`](RESEARCH_BRIEF.md) for the faculty discussion proposal and [`ROADMAP.md`](ROADMAP.md) for staged project direction.
