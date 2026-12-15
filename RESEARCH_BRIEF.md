# Faculty discussion brief: Rakshak sensor-simulation research

**Status:** Early concept for discussion with Arkansas State University faculty. This is not an IRB application, approved protocol, safety case, or request to begin collecting data.

## Draft abstract

Rakshak is an educational connected-care project whose first technical experiment explores whether time-series motion patterns can support human review of simulated vehicle-impact events. The current prototype accepts only explicitly simulated, versioned sensor readings and has no physical sensor input, patient records, or external alerting. Its deterministic rules are evaluated against 25 hand-authored synthetic negative scenarios: four currently produce HIGH severity and 18 recommend manual review. These fixtures are regression tests, not independent observations or estimates of real-world performance; one constructed positive scenario cannot establish recall. This proposed research would first compare sequence-based methods using synthetic and safely staged, non-crash motion traces under a protocol reviewed by faculty and the institution's human-subjects/IRB office before any participant recruitment or data collection. Scenarios, labels, exclusions, analysis code, and acceptance criteria would be set before evaluating held-out traces. The exploratory outcomes would include high-severity results on negative scenarios, detection of staged challenge profiles, manual-review workload, missing-data behavior, and processing latency, with uncertainty and limitations reported. No live dispatch, emergency notification, clinical use, or claim of crash-detection effectiveness is proposed.

## What exists today

- The backend uses version-1 readings marked `is_simulated: true`; real readings are rejected.
- The fixed suite contains 25 synthetic negatives across hard braking, potholes, sensor drops, phone drops, and speed bumps.
- The current rules produce 4/25 HIGH/CRITICAL results (16%) and 18/25 manual-review recommendations (72%) on that fixture set.
- The only positive is one constructed collision-like fixture; there is no independent positive set, sensitivity estimate, validated sensor path, or field evidence.
- The browser demo uses synthetic values, a cancellable countdown, optional Gemini analysis with a timeout, and local-rule fallback. It never dispatches or contacts anyone.

These are software regression observations only. They are not measurements of people, vehicles, devices, or actual incident performance.

## Possible study direction after university guidance

Start with a bench-based, non-crash study of benign motion and controlled challenge profiles—not emergency response or active-driving behavior. Candidate conditions for faculty review could include ordinary handling, walking, gentle orientation changes, controlled vibration, and phone placement/drop onto an approved padded surface. Do not ask participants to create hazardous driving events, use a phone while driving, or stage collisions. A stationary fixture or an approved existing dataset may be safer and more appropriate.

Before any recording or participant involvement:

1. Ask faculty and the university's designated human-subjects/IRB office whether the activity is research, whether review or a formal determination is required, and what approvals apply. Do not infer exemption or approval.
2. Have qualified reviewers define intended use, safe scenarios, device/mounting methods, consent language, recruitment, data fields, sample-size rationale, retention/deletion, access, and incident handling.
3. Freeze the scenario labels, analysis plan, and acceptance criteria before collecting or examining held-out evaluation traces. Keep development and evaluation traces separate.
4. Prefer a local, opt-in logger with no GPS, audio, video, names, account identifiers, or network transmission unless the approved protocol specifically justifies them. Treat motion traces as potentially sensitive; document minimization, access, retention, and deletion.
5. Keep collected traces outside the current backend until a separately reviewed schema, consent/data-handling plan, and ingestion path exist. Never mark real readings as simulated to bypass validation.
6. Do not send participant or field traces to Gemini or any external service without explicit institutional, privacy, security, and participant approval. A live API comparison is not needed to begin this research discussion.

## Questions for a faculty adviser

- Is a controlled bench study or analysis of an existing, appropriately licensed dataset a better first project?
- Which department and faculty expertise best fit embedded sensing, time-series analysis, transportation safety, or human factors?
- What institutional review or determination is required before recruiting people or recording device data?
- Which sensors, mounting conditions, and sampling rates are feasible and safe to study?
- How should staged positives and benign confounders be labeled independently?
- What statistical plan and sample size are needed to report useful uncertainty without overstating results?
- What data may be retained, where may it be stored, who can access it, and when must it be deleted?

## Current stop/go status

The provisional gates in [`PILOT_EXIT_CRITERIA.md`](PILOT_EXIT_CRITERIA.md) currently fail the synthetic-negative HIGH/CRITICAL target (4/25). They are proposed research gates, not medically validated acceptance limits. A passing synthetic suite, staged challenge set, or class project would still not establish real-world safety or authorize a pilot. Keep the existing safety boundary in [`SAFETY_CONTRACT.md`](SAFETY_CONTRACT.md): simulated input only, human review only, no emergency dispatch.
