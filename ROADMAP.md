# Rakshak roadmap

This roadmap separates the **current researchable experiment** from Rakshak's broader **long-term connected-care vision**. Items below are intentions, not implemented services or commitments to deploy.

## Current focus: vehicle-impact research preparation

The buildable scope today is a non-production vehicle-motion simulation and evaluation harness. The backend accepts only marked-simulated snapshots (`POST /analyze`) and synthetic sequences (`POST /analyze-sequence`). Real-world data collection is paused until the upcoming Bachelor of Science in Computer Science begins, faculty adviser review is available, and any required research ethics review, written clearance, and site permissions are complete. Nothing here detects real crashes or contacts anyone.

### Before academic guidance

- Keep the scenario generator deterministic, labeled, and explicitly synthetic.
- Make evaluation reproducible and prevent participant/trip leakage when a suitable dataset is selected.
- Review dataset license, modality, sampling, labels, unit of observation, and suitability with a faculty adviser before importing it.
- Do not add physical sensor capture, GPS, participant records, persistent storage, dispatch, or live notification.
- Keep the repository's existing safety contract and human-review boundary executable.

### Months 1–3 after adviser engagement

- Select a public dataset only if reuse terms, labels, and sensor modality fit the research question; document exclusions and limitations.
- Build a dataset-specific adapter and replay harness with group-wise train/test separation.
- Establish and report a deterministic local baseline first. A small ML baseline is optional and depends on data quantity and adviser guidance.
- Freeze metrics, split strategy, and acceptance criteria before inspecting held-out results.

### Months 4–5

- Only if approved data and a defensible baseline exist, compare an optional Gemini second-opinion stage on the same permitted held-out traces.
- Report false alarms, recall on staged positives, manual-review workload, failures, latency, token usage, and estimated cost.
- Preserve offline local behavior. Gemini must not suppress a local candidate for human review; timeout or unavailability must remain visible and go to human review, never silent clearance.
- Do not send human or sensitive traces to an external model without required institutional and participant approval.

### Months 6–7

- Prepare a faculty-reviewed research proposal and demo with limitations, reproducible results, and open questions.
- If any participant data is proposed, obtain the required review decision and written approval or clearance from the responsible research ethics committee or authority before recruitment or collection.
- Validate the written consent, minimization, access, retention, and deletion plan before any approved collection.

## Separate Emergency Core simulation

The Kafka-backed synthetic Emergency Core is a separate architecture experiment, not a validated crash detector or live response service. Its deterministic lifecycle, PostgreSQL incident-history adapter and optional candidate consumer use synthetic events only. The consumer is separate from the Kafka worker. A separate optional review consumer and manual review queue are also implemented for simulation; review decisions do not trigger dispatch or replay. The restriction on persistent storage above applies to participant data in the vehicle-impact research experiment; the isolated synthetic storage experiment does not authorize collecting real data.

Phase 1 source implementation was merged after synthetic CI passed. The automated checks cover synthetic integration paths; they do not replace faculty-supervised research verification. See the [Phase 1 handoff](experiments/emergency-core/PHASE_1_HANDOFF.md) and [review record](experiments/emergency-core/PHASE_1_REVIEW_RECORD.md).

Next: agree the next milestone and its acceptance criteria before expanding scope. Keep the research review tasks for restart, redelivery, partial publication and concurrency open until approved review. Role-specific interfaces and healthcare integrations remain longer-term plans; no live dispatch or patient data is authorized.

## Long-term vision: connected care

Rakshak began with a broader concept for connecting patients with clinicians, medicine providers, hospitals, blood donors, and emergency support, with patient-controlled access to health information. The public website is a concept/mockup, not an integrated care service.

The canonical healthcare exploration is [`experiments/healthcare-ecosystem/`](experiments/healthcare-ecosystem/README.md): pure, in-memory, synthetic-only simulation modules used by the care-portal and blood-coordination previews. The older standalone four-role Express + SQLite demo in `experiments/health-ecosystem/` is retained as a frozen reference demo; it is not the target architecture and its accounts or persistent schema should not be extended.

Potential future areas—each requiring qualified safety, privacy, legal, regulatory, operational, and partner review—include:

- Patient-authorized access to health history and clinician workflows.
- Medicine ordering and fulfillment through verified, licensed providers.
- Blood donation and request coordination with authorized organizations.
- Ambulance or emergency-support coordination with accountable partners.
- Resilient/offline communication research where lawful and technically validated.

Do not build accounts, a medical-record database, live provider matching, emergency dispatch, ambulance coordination, or radio messaging as the next milestone. Those ideas require a concrete partner, approved use case, data-minimization design, access/audit/retention controls, and independent review. The accident-detection experiment does not validate these separate product areas.

## Gates before any pilot or live integration

Use [`PILOT_EXIT_CRITERIA.md`](PILOT_EXIT_CRITERIA.md) and [`SAFETY_CONTRACT.md`](SAFETY_CONTRACT.md). In brief: independent reviewer input, a defined jurisdiction and approved protocol, representative held-out evidence with uncertainty, hardware validation, documented human override, and approved privacy/security/operational controls are prerequisites. Current synthetic results fail the proposed 0 HIGH/CRITICAL negative-fixture gate and cannot establish real-world readiness.
