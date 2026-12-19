# Synthetic worker replay design

Status: proposal, not implemented. Synthetic data only; no live dispatch.

## Current behavior
The worker's in-memory ledger suppresses identical IDs only within one process. A restart or partial publication can repeat stage messages. Storage deduplicates incident records, but this does not make all outputs exactly-once.

## Proposed boundary
Persist a canonical validated event and its stage publication state in PostgreSQL. Use a unique event ID and compare canonical payloads on repeat; stop on conflicting payloads. Keep Kafka as the event backbone. Use a transactional outbox for the four stage messages, with a unique (event ID, stage) key. Store the input event and outbox rows in one transaction before committing the raw input offset.

An outbox publisher sends pending rows to Kafka and records successful publication. A crash after send but before recording success can still duplicate messages. Every downstream consumer must therefore use stable event/stage IDs and durable deduplication. Do not claim exactly-once delivery. Preserve stage ordering where required; define it explicitly before implementation.

## Failure tests
- Repeat the same input before and after worker restart: one logical event and one outbox row per stage.
- Reuse an ID with a different payload: reject without committing the input offset.
- Stop after database commit but before input offset commit: replay safely.
- Stop after Kafka send but before outbox acknowledgement: tolerate duplicate delivery downstream.
- Stop during publication: resume pending stages without losing messages.
- Test broker and database outages and recovery using disposable services.

## Safety and scope
All tests use synthetic events and isolated services. Dispatch proposals remain manual-review only. No external notifications or live emergency integrations. Review against the safety contract before any implementation or pilot. Healthcare remains outside this change.
