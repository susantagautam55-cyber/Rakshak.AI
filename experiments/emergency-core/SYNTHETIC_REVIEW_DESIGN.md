# Synthetic manual review queue design

## Purpose

Plan a durable review workflow for invalid or conflicting synthetic events. This is a design proposal, not an implemented capability or authorization for real-world use.

## Proposed flow

1. Preserve the original event and its topic, partition and offset in a durable review record.
2. Require an operator to inspect the event alongside the canonical event and incident history.
3. Record the reviewer, decision, reason and timestamp.
4. Permit a controlled retry only after an approved decision; retain the original record and outcome.
5. Never initiate dispatch from this workflow.

## Persistence

Use the existing PostgreSQL infrastructure for the initial implementation, with separate review tables and explicit module boundaries. Define a unique source identity using topic, partition and offset to prevent duplicate review records. Store the original payload, failure classification, review status and audit history. Do not overwrite the original payload.

## Processing and recovery

The current consumer does not acknowledge rejected messages. A future design must specify when a review record is durably committed and whether the source offset may then advance. Review and replay must be separately authorized and auditable. Define behavior for database failure, duplicate delivery and interruption between persistence and acknowledgement before implementation.

## User experience

Provide an operator view with a clear reason, source position, current review state and history. Show pending items and distinguish transient failures from conflicts. Keep emergency coordination separate from review actions.

## Acceptance criteria

- Repeated delivery does not create duplicate review records.
- A failed persistence attempt does not acknowledge the source offset.
- Conflicting payloads do not modify canonical incident history.
- Review decisions and retry outcomes remain auditable.
- No automated dispatch or live decision-rule modification occurs.

## Open decisions

Define retention, reviewer roles, notification ownership, replay approval and recovery procedures before implementation. Validate with synthetic integration tests before considering real-world data.
