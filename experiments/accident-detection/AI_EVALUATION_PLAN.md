# AI evaluation and safety boundary plan

Status: design plan only. No dataset, model training, external upload, model
change or runtime evaluation is added by this document. University adviser
review, ethics approval where required and dataset approval remain required
before any real or collected data work.

## Purpose

Keep the accident-detection experiment evaluation-first instead of model-first.
The local deterministic rules remain the primary decision path. Any optional
Gemini comparison is a secondary research step on approved held-out synthetic
or public traces and cannot suppress a local candidate for human review.

## Current boundary

- The backend accepts only explicitly simulated snapshots and sequences.
- Local rules produce the baseline result for manual review.
- Gemini is optional, schema-checked and untrusted. Timeouts, malformed output
  and unavailable service fall back to local rules without silent clearance.
- The system does not read physical sensors, store participant records, send
  notifications or trigger dispatch.
- Existing fixed synthetic metrics are regression examples, not real-world
  estimates.

## Future output contract

Any future AI comparison should report the following fields without clinical
or participant identifiers:

| Field | Meaning |
| --- | --- |
| Schema version | Version of the model-comparison result contract |
| Model identifier and version | Exact optional model configuration used |
| Input reference | Synthetic fixture or approved trace identifier only |
| Local result | Deterministic baseline label and review recommendation |
| Model result | Optional model label or failure status |
| Confidence context | Clearly labelled demonstration context, never a probability or clinical uncertainty claim |
| Reason codes | Structured reasons separate from free-text explanation |
| Human review required | Always true for candidate results |
| Failure state | Timeout, invalid output or unavailable service kept visible |
| Latency and usage | Measured latency and token usage for cost reporting |
| Fallback path | Whether local review remained available |

## Evaluation sequence

1. Complete [DATASET_SCREENING_CHECKLIST.md](../../DATASET_SCREENING_CHECKLIST.md)
   before selecting or importing any dataset.
2. Confirm data license, modality, labels, grouping identifiers and ethics
   requirements with the faculty adviser.
3. Freeze the evaluation protocol, split strategy, metrics and exclusions
   before inspecting held-out results.
4. Report the deterministic local baseline separately from synthetic
   regression fixtures.
5. If approved, compare optional Gemini output on the same held-out traces.
6. Report false positives on negatives, recall on staged positives, manual
   review workload, failures, latency, token usage and estimated cost.
7. Preserve offline local behavior and visible failure states; never remove a
   local review candidate because an external model failed or disagreed.

## Data and privacy rules

- No real patient, participant, location or vehicle traces without recorded
  institutional approval and consent.
- Do not send traces to an external model without approved scope.
- Keep generated fixtures separate from public or participant data.
- Store only the minimum evaluation evidence needed for reproducibility.
- Do not use evaluation outcomes to claim real-world crash detection,
  clinical safety or pilot readiness.

## Prohibited work in this phase

- No physical sensor capture, GPS collection or participant records.
- No training on unapproved data.
- No live notifications, dispatch or emergency-service contact.
- No threshold tuning against held-out evaluation results.
- No claim that automated checks replace faculty-supervised review.

See [RESEARCH_BRIEF.md](../../RESEARCH_BRIEF.md),
[PILOT_EXIT_CRITERIA.md](../../PILOT_EXIT_CRITERIA.md),
[SAFETY_CONTRACT.md](../../SAFETY_CONTRACT.md) and
[RESEARCH_HANDOFF_CHECKLIST.md](../../RESEARCH_HANDOFF_CHECKLIST.md).
