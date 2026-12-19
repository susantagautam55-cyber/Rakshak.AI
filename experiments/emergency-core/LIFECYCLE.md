# Synthetic incident lifecycle

The standalone reducer in lifecycle.js accepts explicitly simulated commands only. It does not publish to Kafka or send notifications. The existing worker is unchanged.

States: detected → under_review → confirmed → resolved; under_review → dismissed. Resolved and dismissed are terminal. Confirmation is a simulated review outcome, not a dispatch authorization.

Each command carries an incident ID, event ID, UTC timestamp, actor label and reason. The reducer records the rule version and transition history. Identical repeated commands return the existing state; conflicting event IDs, invalid transitions and earlier timestamps are rejected. Equal timestamps are allowed; arrival order breaks ties.

This is an in-memory building block, not durable storage. State must be supplied by the caller; restart recovery, concurrency, Kafka integration, timeout policy and durable replay remain future work. Actor labels are synthetic, not authenticated identities. Never connect this experiment to live emergency operations.

Run `npm test` from this directory to run the local simulation tests.
