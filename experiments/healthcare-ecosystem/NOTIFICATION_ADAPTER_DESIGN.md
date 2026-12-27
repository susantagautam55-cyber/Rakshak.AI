# Notification delivery adapter boundary

Status: design note only. No delivery adapter, provider integration,
persistent deduplication or live messaging is implemented. All current
previews remain in-memory and synthetic-only.

## Purpose

Define the boundary between the simulated notification planning and queue
modules and any future delivery adapter so the work can be reviewed before
real messages are considered.

## Current preview boundary

- `notification-plan.js` creates simulated plans with channels, recipients,
  templates, priorities and stable idempotency keys.
- `notification-tracking.js` and `notification-queue.js` track simulated
  attempts and receipts in memory.
- The modules do not send messages, store records durably, enforce concurrency
  control, verify provider callbacks or establish that a person saw a message.
- A delivered receipt is not a coordinator acknowledgment.

## Required components before any adapter

### Consent and content

- Recheck consent when a plan is created and immediately before any send.
- Accept only explicit, own boolean consent values for supported channels; inherited or accessor values must not grant permission.
- Keep consent decisions and revocation per recipient and channel.
- On revocation, cancel queued and failed attempts before another send or retry.
- For a provider-accepted in-flight send, stop future retries but retain the in-flight state so its final receipt can be recorded. Explain that revocation cannot retract a message already accepted by a provider.
- Resolve recipients only from an approved directory or roster.
- Keep clinical details, slip images and unnecessary identifiers out of
  notification payloads.
- Define retention and deletion handling for any stored recipient data.

### Durable idempotency and scheduling

- Persist each per-recipient, per-channel idempotency key with an atomic claim
  before contacting a provider.
- Define queue states and allowed transitions, including lease expiry, retry
  scheduling and terminal failures.
- Use provider-side idempotency where supported, while still assuming
  duplicate delivery can occur.
- Record enough to explain a duplicate, missed or delayed attempt without
  storing unnecessary clinical content.

### Delivery receipts and retries

- Authenticate provider callbacks and verify receipt signatures before accepting any provider receipt.
- Require a strict receipt shape, a positive attempt number, a valid timestamp and a unique receipt identifier in the current synthetic tracker.
- For a live adapter, namespace receipt identifiers by the authenticated provider before deduplication.
- Deduplicate receipt identifiers and reject conflicting duplicates, stale attempts and out-of-order transitions.
- Allow a valid final receipt for a provider-accepted in-flight message after consent revocation, without making the message retryable.
- Define provider-specific mappings for accepted, delivered, failed and
  unknown outcomes.
- Enforce bounded retry limits and make exhausted attempts visible to an
  authorized operator.
- Authorize retry actions server-side against the authenticated operator,
  current request ownership and duty status. Never trust a browser role
  selector or a caller-supplied recipient ID as proof of permission.
- Preserve cancellation history while acknowledging that an already sent
  message cannot be retracted.

### Audit and operations

- Record who created, approved, cancelled or retried a notification request.
- Keep audit entries minimal and protect them with defined access rules.
- Keep coordinator ownership until an incoming coordinator explicitly
  accepts a handover. An expired handover must remain visible for owner review
  and must not silently disappear from the operator queue.
- Define outage recovery, incident handling and retention limits with the
  partner organization.
- Provide an operator-visible failure path instead of silently dropping work.

## Manual fallback

When an adapter is unavailable, the workflow falls back to a
partner-approved manual contact route. No automatic escalation to emergency
services, dispatch or clinical action is authorized. A failed delivery must
never be represented as an acknowledgment.

## Non-goals

- No live SMS, push, voice or email provider integration in the current
  milestone.
- No real patient, staff or provider data.
- No healthcare event may trigger Emergency Core dispatch or change its
  decision boundary.
- No persistent database implementation without approved privacy, security
  and retention requirements.

## Open decisions for partners and faculty

- Channel order, timing and consent rules for routine and urgent messages.
- Retry limits, backoff schedule and escalation thresholds.
- Provider-specific receipt definitions and required verification evidence.
- Recipient data retention and deletion periods.
- Ownership of templates, on-call rosters and manual fallback procedures.
- How to demonstrate that delivery is never treated as acknowledgment.

See the [pilot workflow](../../HEALTHCARE_PILOT_WORKFLOW.md), the
[healthcare ecosystem README](README.md) and the
[roadmap](../../ROADMAP.md) for the surrounding boundaries.
