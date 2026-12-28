# Draft non-crash telemetry protocol for faculty discussion

**Status: proposal only. This is not an ethics review submission or approval, safety plan, or authorization to recruit participants, operate a vehicle, or collect data. No participant data has been collected.**

## Purpose and limits

Discuss with a future faculty adviser during the upcoming Bachelor of Science in Computer Science whether a later, minimal study of **non-crash vehicle-motion traces** is appropriate. The first aim would be to characterize sensor variability and benign confounders—not to detect crashes, estimate emergency risk, or evaluate a medical product. Any later study question, procedures, consent materials, retention period, and acceptance criteria must be reviewed through the research ethics process required by the responsible institution and the rules that apply where the study takes place. Obtain written ethics approval or clearance, plus any required site and safety permissions, before recruitment or collection.

The current prototype is synthetic-only. Do not send physical measurements to `/analyze` or `/analyze-sequence`; do not adapt either endpoint for participant traces.

## Required approvals before any collection

- Identify a faculty supervisor and ask the institution which research ethics committee or authority is responsible for review. Obtain its written decision and any required approval or clearance before recruitment, collection, or access to restricted data.
- Obtain review from the relevant road/vehicle safety lead and privacy/security office; resolve local legal, insurance, and site requirements.
- Finalize a written protocol, hazard/stop plan, consent and withdrawal process, data access list, retention/deletion schedule, and analysis plan before recruitment.
- Do not recruit students in a way that creates instructor, employment, grading, or other coercive pressure. Participation must be voluntary and unrelated to academic standing.
- Do not collect data until every required institutional approval is documented. If review is not granted, do not proceed.

## Proposed staged activities

1. **Bench characterization first:** Mount a phone securely on a stationary test fixture. Record ordinary handling, gentle fixture vibration, and controlled orientation changes. Conduct any phone-drop demonstration only while stationary, over a soft surface, at a faculty-approved height; inspect the device and stop if damage or risk is possible.
2. **Closed-course review before vehicle motion:** If the adviser and institution approve, consider low-speed, professionally supervised, closed-course runs with a secured phone mount. Normal motion is the primary activity. Speed bumps or road-surface features may only be traversed when already part of a reviewed course and judged safe by the operator; never create a hazard or seek out potholes.
3. **No induced adverse events:** Do not stage a crash, hard braking, swerving, distraction, unsafe speed, phone handling, or a phone drop in a moving vehicle. Do not ask a driver to read, operate, or monitor a phone. A phone-drop scenario remains a stationary bench test.
4. **Public-road commutes are not the initial study:** Any later passive commute observation would require separate institutional and safety approval. No route changes, deliberate road-feature encounters, or device interaction while driving are allowed.

The exact activities and sequence are tentative and must be revised with faculty and safety reviewers. A participant or operator may stop a session at any time without penalty.

## Mounting and session procedure

- Use one institution-approved phone model or record only a broad model class; do not collect device serial numbers, advertising IDs, account identifiers, or contact lists.
- Use a tested, firmly secured mount in a fixed, preselected position. Record the mounting position and device orientation as protocol metadata; do not move or adjust the phone during a moving session.
- Check mount stability and battery/temperature before each session. If the mount loosens, the device overheats, traffic/weather becomes unsafe, or anyone feels uncomfortable, stop safely and end the session.
- Use an approved sampling rate and test the recorder on the bench first. Record relative monotonic sample offsets, not wall-clock timestamps, wherever feasible.
- Do not use the phone screen, camera, microphone, GPS, cellular location, or cloud backup during a session. The driver must not interact with the phone.
- Record only the fields approved in the final protocol. Candidate minimal fields are accelerometer axes, orientation estimates, relative elapsed time, sample-quality flags, device/mount class, and a coarse activity label. Speed is optional and should be excluded unless an approved non-location source is justified.

## Consent, privacy, and data handling

- Explain the research purpose, synthetic-only project boundary, activities and foreseeable risks, what is recorded, who can access it, retention/deletion, withdrawal limits, and that no emergency service is contacted.
- Obtain affirmative, documented consent using institution-approved materials before any participant activity. Store consent records separately from sensor traces.
- Assign a random study code. Keep any re-identification key separate, encrypted, access-restricted, and only if the institution determines it is necessary. Do not put names, emails, phone numbers, exact dates/times, addresses, license plates, routes, or GPS in the trace dataset.
- Convert timestamps to session-relative offsets; strip location and free-text metadata; inspect exports for identifiers before sharing. Avoid collecting audio/video or bystander data.
- Treat motion traces as potentially re-identifiable even after direct identifiers are removed. “Anonymized” must not be claimed without a qualified review; use “coded” or “de-identified” only as the institution directs.
- Store data only in an institution-approved encrypted location with least-privilege access and audit controls. Do not use public repositories, personal cloud drives, or Gemini/other external AI services for participant data.
- Set retention, deletion, backup, breach response, and withdrawal handling with the institution before collection. No schedule is selected in this draft.

## Analysis and release boundaries

- Keep all future field traces in a separate, access-controlled research dataset and a separately reviewed format; never label them `is_simulated: true` or send them to the current simulation endpoints.
- Freeze labels, exclusions, train/test grouping, metrics, and thresholds before opening held-out results. Split by participant, vehicle, or trip—not by overlapping windows from the same trip.
- Report sample counts, uncertainty, missingness, and limitations. Do not describe synthetic pattern consistency as crash-detection accuracy.
- Do not use the data to trigger alerts, contact emergency services, or make clinical decisions. Sharing outside the research team requires separate approval and a documented de-identification and license review.

## Questions for the adviser and institutional reviewers

- Is this question appropriate for a student research project, and what institutional determination is required?
- Which stationary bench and closed-course activities are acceptable, and who is qualified to supervise them?
- Which sensor fields and sampling rate are necessary to answer the research question without collecting location or identifiers?
- What consent, recruitment, withdrawal, access, retention, and deletion rules should apply?
- What dataset format, annotation process, split strategy, sample-size justification, and pre-registered metrics are defensible?
- What review is needed before any derived results, code, or data can be shared publicly?

Until these questions are resolved in writing, do not collect real telemetry.
