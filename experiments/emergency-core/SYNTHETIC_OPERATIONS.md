# Synthetic candidate retry operations

## Scope

This runbook describes the current synthetic Emergency Core experiment, not a production emergency service. It does not authorize dispatch or use with real patient data. Manual review remains required.

## Current behavior

The candidate consumer records an incident in PostgreSQL before acknowledging its Kafka offset. An identical redelivery is idempotent. A reused event ID with a different command is rejected. A database failure or rejected candidate does not acknowledge the offset. An offset acknowledgement failure after a database commit may cause redelivery; an identical retry does not add another history entry.

The raw worker similarly persists the canonical event and outbox records before acknowledging its input. Outbox publication may be repeated after an acknowledgement loss or process interruption.

## Operator review

1. Identify the affected consumer, topic, partition and offset from the available operational evidence. Preserve the original event and relevant logs in an approved restricted location.
2. Determine whether the failure is transient (for example, database unavailability) or a conflicting or invalid event. Do not change an event ID or payload merely to force processing.
3. For transient failures, restore the dependency and allow the same message to be retried. Verify the incident history and consumer position after recovery.
4. For conflicting or invalid events, pause the affected processing path and refer the event to an authorized reviewer. Compare the canonical event and incident history before deciding on a documented resolution.
5. Do not manually advance an offset or delete a message without an approved recovery decision and an auditable record. Never treat a synthetic candidate as authorization to dispatch.

## Known gaps

The experiment does not yet implement a durable quarantine queue, operator review interface, alerting, or an approved replay and offset-management procedure. A failing message can block progress on its partition. These capabilities and their operational ownership must be designed and tested before any real-world deployment.

## Verification

The synthetic integration suite covers duplicate delivery, publication acknowledgement loss, process interruption, offset acknowledgement failure, and conflicting candidate rejection. These tests do not establish production readiness or clinical safety.
