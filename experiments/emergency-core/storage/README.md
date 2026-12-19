# Synthetic incident storage design

001_incident_history.sql is a proposed PostgreSQL schema, not an automatic migration. It is not connected to the worker. Synthetic data only; no patient information or live dispatch.

The incident row represents the latest state; history rows represent accepted transitions. Revision numbers are per incident. The event ID is unique within an incident. The schema alone does not enforce the lifecycle or guarantee that the snapshot matches history.

## Next implementation

- Use the existing lifecycle reducer to validate transitions.
- In one transaction, read the current revision, validate the command, append history and update the snapshot. Reject or retry concurrent revision conflicts.
- For a repeated event ID, compare the normalized command with the stored command. Return the prior result for an identical command; reject conflicting content.
- Commit the database transaction before acknowledging the Kafka input. Plan for redelivery after a crash between commit and acknowledgement.
- Test rollback, duplicate delivery, conflicting IDs, concurrent updates, restart and replay against PostgreSQL.
- Define retention, backup and recovery before any use beyond synthetic simulation.

The schema is a design proposal; it has not been applied to a database or validated by an integration test. No external actions are authorized by a confirmed state.
