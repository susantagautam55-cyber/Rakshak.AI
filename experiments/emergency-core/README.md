# Emergency Core: synthetic Kafka experiment

This is a local, non-production starting point, not a live emergency service. No real sensor input, patient data, notifications or dispatch are supported. It does not modify the existing accident-detection API or safety contract.

The target architecture keeps Emergency Core outside the healthcare database and gives it separately scoped service identities and Kafka topics. The healthcare backend must not have credentials or permissions to read Emergency Core storage or publish to its topics. Local or CI infrastructure may be shared only when separate databases, credentials and topic ACLs enforce the boundary. This is a design rule, not a claim that a production isolation environment already exists.

## Local run
Install Docker with Compose and Node.js 20+.
From this directory:

```sh
docker compose up -d --wait
npm install
npm test
npm run init
npm run worker
```

In a second terminal, in the same directory, run `npm run demo`. The worker prints a synthetic event ID. To inspect a topic:

```sh
docker compose exec kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:29092 --topic dispatch.commands --from-beginning
```

Ctrl+C stops the worker or consumer. `docker compose down` stops the broker while retaining its volume. `docker compose down -v` deletes all local broker data; use only if you intend to discard it.

## Flow and limitations
The worker consumes raw.incoming and publishes decoded.events, incidents, dispatch.commands and telemetry. All messages are synthetic. A dispatch command is only a review proposal; nothing contacts external services. No AI or live decision logic is changed.

One local broker and one partition per topic are for development only. This is not a cluster or a high-availability deployment. Processing is at least once: a crash between publishing and offset commit can duplicate outputs. Consumers must deduplicate by event ID before any future integration. Invalid messages stop the worker for manual investigation; no dead-letter handling yet. No production authentication, offline device buffer, hospital integration, or real dispatch is implemented. Never connect this experiment to live emergency operations.

The optional incident-history and review-queue consumers are separate from the worker. See [storage/README.md](storage/README.md) for setup, limitations and the review workflow. Neither consumer authorizes dispatch.

The isolated [review-report/](review-report/README.md) directory contains local, read-only utilities for summarizing, comparing, rolling up and linting manually prepared synthetic review records. They do not connect to services, modify inputs or change the deferred verification status.

The Phase 1 synthetic CI workflows passed on the final PR head before merge. This does not establish real-world readiness. University-supervised research verification, including the remaining review tasks in the handoff, is deferred. Keep healthcare separate from live emergency operations.

## Worker ledger

The worker remembers up to 10,000 validated event IDs during its lifetime. Identical repeats are skipped; conflicting payloads with the same ID stop processing. A full ledger stops processing instead of silently evicting entries.

This ledger is in memory only. Restarts, rebalances and failures during partial publication can still produce duplicates. It is not durable idempotency and must not be used for live dispatch. Persistent storage and replay tests remain necessary.

## Phase 1 handoff

See [the synthetic handoff](PHASE_1_HANDOFF.md) for the implementation inventory and deferred verification checklist.
