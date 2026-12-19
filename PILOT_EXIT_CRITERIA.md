# Pilot exit criteria

**Status: blocked.** This document defines a review gate, not permission to run a pilot.

## Current evidence

- The experiment has 25 hand-authored synthetic negative fixtures in five categories. They are deterministic regression examples, not observations from people, vehicles, or hardware.
- The current local rules return HIGH for 4/25 negatives (16%) and recommend manual review for 18/25 (72%). The known HIGH confounders combine a pothole or phone drop with braking, or involve a sharp/high-speed bump.
- There is no independent held-out dataset, no validated physical sensor interface, and no field-performance evidence.
- No clinician or emergency-response reviewer has reviewed this fixture set yet. Reviewer feedback must be gathered and recorded; it must not be inferred from this document or represented as completed.

These metrics do not estimate real-world performance and must not be used to claim safety, readiness, or acceptable risk.

## Provisional quantitative stop/go targets

These are conservative **research gates**, not medically validated acceptance limits or permission to collect data. A qualified clinician and emergency-response reviewer must review and ratify them before any field-data protocol starts. If they reject a target, revise it before collecting or opening held-out labels; never loosen a threshold after looking at evaluation results.

| Measure | Proposed pass target | Failure condition | Current status |
|---|---|---|---|
| HIGH/CRITICAL outputs on the fixed 25-case synthetic negative set | 0/25 | Any HIGH or CRITICAL result | **Fail: 4/25** |
| HIGH/CRITICAL outputs on a preregistered, independently labeled negative evaluation set | 0 observed | Any HIGH or CRITICAL result; also report denominator and uncertainty, since zero observed is not zero risk | Not collected |
| Staged positive challenge profiles | 100% produce at least `REVIEW` | Any profile produces `LOW` | Not enough independent profiles; the single synthetic collision fixture is not a sensitivity estimate |
| Automated external notification or dispatch | 0 | Any contact, dispatch, or notification | Pass in current prototype only |
| Backend tests and safety-contract checks | 100% pass | Any failed or skipped required check | Both manual and push-triggered CI runs pass automatically on `main`
| Dependency audit | 0 moderate-or-higher vulnerabilities | Any moderate-or-higher finding | Pass on current lockfile |

These targets intentionally do not set a maximum manual-review rate: reducing review workload without evidence could hide missed incidents. Report manual-review counts and rates for every scenario group, and have qualified reviewers set any workload limit before evaluation. Meeting these proposed gates would still not establish pilot readiness; the independent review, representative sample-size justification, hardware validation, and other gates below remain mandatory.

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

Do not add a database, account system, or persistent review backend to the current accident-detection prototype. The separate `experiments/emergency-core/storage` adapter is a synthetic-only, disposable database experiment; it is not a patient store, persistent review service, or pilot approval. Its existence does not satisfy this gate. The existing `care-portal.html` and `profile.html` pages are strictly in-memory, fictional UI mockups with no storage or real users. Before persistence is designed, define data minimization, access roles, audit history, retention/deletion, backups, and incident response with qualified privacy/security review. Then add only the smallest reviewed API-backed store needed for that workflow; keep raw sensor and location data out unless explicitly justified and approved.

## Current regression command

From `experiments/accident-detection/backend/`, run `npm run validate`. CI reports the fixed synthetic negative-set results. A change to rules or fixtures that changes the reported results requires review, but passing this synthetic regression set does not satisfy the pilot gate.
