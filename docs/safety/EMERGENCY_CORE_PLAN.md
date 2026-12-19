# Emergency Core safety plan

## Scope
Educational research prototype using synthetic events only. No live sensors, patient data, notifications or emergency dispatch. This plan is not a safety certification or a claim of clinical readiness.

## Architecture
Keep Kafka as the event backbone. Emergency Core comes first; connected healthcare is a later extension. Keep deterministic incident decisions separate from optional advisory model outputs. Models must not change live decision rules or authorize dispatch.

## Next increment: incident lifecycle
1. Define explicit incident states and allowed transitions, with terminal states.
2. Require stable incident and event identifiers; reject duplicate or out-of-order transitions safely.
3. Record transition reason, timestamp, actor/source and rule version.
4. Test invalid transitions, duplicates, delayed events, restart and replay behavior.
5. Specify timeout and escalation behavior before any real-world integration. A timeout must not silently imply that help was sent.

## Hazards to track
| Hazard | Potential consequence | Prototype mitigation |
| --- | --- | --- |
| False alarm | Unnecessary response | Manual review; synthetic-only scope |
| Missed event | Delayed assistance | Track missed synthetic cases; do not claim real-world recall |
| Duplicate event | Repeated response | Deduplication and idempotent transitions |
| Lost connectivity | Delayed or missing information | Explicit pending state; test recovery |
| Incorrect model output | Misleading review | Advisory only; deterministic core |
| Lost state on restart | Inconsistent incident history | Document in-memory limitations; durable storage later |

## Evidence and change control
Link each requirement to a test and a recorded result. Record rule and model versions, fixture provenance and known limitations. Review changes to decision rules before release; never allow automatic live self-modification. Synthetic tests do not establish real-world performance.

## Interfaces
Plan role-specific views on the same backend: citizen SOS, clinician review, hospital coordination, ambulance, police and administrator. Prioritize clear status, accessibility, low bandwidth and explicit distinction between simulated and actual actions. Do not show a dispatch as sent without confirmation. Design these views after the core lifecycle is defined.

## Later work
Evaluate durable incident storage, offline synchronization and recovery. Consider healthcare interoperability adapters only when the core is stable. Obtain appropriate ethics, privacy, clinical and regulatory review before collecting real data or operating outside simulation.
