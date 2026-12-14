# Pilot exit criteria

**Status: blocked.** This document defines a review gate, not permission to run a pilot.

## Current evidence

- The experiment has 25 hand-authored synthetic negative fixtures in five categories. They are deterministic regression examples, not observations from people, vehicles, or hardware.
- The current local rules return HIGH for 4/25 negatives (16%) and recommend manual review for 18/25 (72%). The known HIGH confounders combine a pothole or phone drop with braking, or involve a sharp/high-speed bump.
- There is no independent held-out dataset, no validated physical sensor interface, and no field-performance evidence.
- No clinician or emergency-response reviewer has reviewed this fixture set yet. Reviewer feedback must be gathered and recorded; it must not be inferred from this document or represented as completed.

These metrics do not estimate real-world performance and must not be used to claim safety, readiness, or acceptable risk.

## Required gate before any pilot

Every item below must be completed and documented before pilot planning can move forward:

- [ ] An independent clinician and an emergency-response/dispatch reviewer (as applicable to the intended use) review the intended-use statement, scenario taxonomy, known confounders, and human-review procedure. Record names/roles with permission, date, feedback, disagreements, and resulting changes.
- [ ] Choose a specific jurisdiction and obtain qualified regulatory, privacy, legal, and operational review. Confirm partner responsibilities, consent, data handling, and incident-response procedures.
- [ ] Define a test protocol and numeric acceptance limits **before** examining the held-out evaluation results. Limits must be selected by qualified reviewers for the intended context, not inferred from this prototype's synthetic fixtures.
- [ ] Evaluate on independently collected and labeled, representative, consented data that was not used to design or tune the rules. A qualified reviewer/statistician must justify sample size and report uncertainty intervals; synthetic fixtures cannot satisfy this criterion.
- [ ] Report, at minimum, high-severity false-positive rate on negatives, sensitivity on positives, manual-review rate/workload, failure-to-analyze behavior, and results by scenario/device/condition where sample sizes support it.
- [ ] Validate the actual hardware, mounting, calibration, sampling, missing-data behavior, and operating conditions. The current backend must continue rejecting real readings until a separately reviewed schema and endpoint exist.
- [ ] Demonstrate that a human can review, reject, or override every candidate result, and that no result automatically contacts a person or service. Review downtime and ambiguous cases explicitly.
- [ ] Obtain documented independent safety review and resolve or explicitly accept each residual hazard before any limited, supervised pilot.

## Persistence gate

Do not add a database, account system, or review dashboard to the current prototype. First identify a specific, approved pilot review workflow and its minimum data requirements. Before persistence is designed, define data minimization, access roles, audit history, retention/deletion, backups, and incident response with qualified privacy/security review. Then add only the smallest reviewed API-backed store needed for that workflow; keep raw sensor and location data out unless explicitly justified and approved.

## Current regression command

From `experiments/accident-detection/backend/`, run `npm run validate`. CI reports the fixed synthetic negative-set results. A change to rules or fixtures that changes the reported results requires review, but passing this synthetic regression set does not satisfy the pilot gate.
