# Synthetic consumer recovery

This is a design note for disposable simulation, not an operational procedure for live incidents.

## Current behavior

The raw, candidate and review consumers acknowledge a source offset only after their database work succeeds. A crash after the database commit but before acknowledgement can cause redelivery. Identical events or source positions are handled by the corresponding storage adapter; conflicting contents are rejected.

Malformed input, conflicting records and database failures must not be treated as successful processing. The current consumers stop on an error. An invalid message can therefore block progress in its partition until an operator investigates. There is no automatic dead-letter queue or automatic replay policy yet.

## Proposed recovery workflow

- Distinguish temporary service failures from invalid or conflicting messages. Do not silently skip either.
- For temporary failures, define a bounded retry budget and delay before restarting consumption. Keep the source offset unacknowledged until storage succeeds.
- For invalid or conflicting messages, stop the affected processing path and record a minimal diagnostic reference to the topic, partition and offset. Avoid logging payload contents.
- Require an authorized operator to inspect the synthetic record and decide whether to correct the producer, quarantine the record, or resume processing. Record the decision and reason.
- Before any future quarantine-and-skip implementation, require durable quarantine storage and an explicit acknowledgement policy. A failed quarantine write must not advance the offset.
- Test restart, duplicate delivery, conflicting content, exhausted retries and failure while recording a quarantine decision using disposable services.

## Open decisions

Retry limits, ownership, retention, access controls and recovery approval are not implemented by this note. Do not connect this experiment to real patient data or live dispatch. Independent failure injection and faculty-supervised verification remain deferred.

| Decision | Needed before | Status |
| --- | --- | --- |
| Retry budget and backoff for temporary failures | Any automatic retry loop | Open |
| Quarantine storage and acknowledgement policy | Skipping or isolating invalid records | Open |
| Operator identity, authorization and approval record | Any quarantine or resume action | Open |
| Diagnostic reference fields and log redaction | Recording a blocked record | Open |
| Retention and deletion for recovery records | Persistent recovery storage | Open |
| Manual fallback when recovery is unavailable | Any operational use outside simulation | Open |
