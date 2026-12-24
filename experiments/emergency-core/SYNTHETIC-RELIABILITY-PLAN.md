# Synthetic reliability review plan

Status: proposed, not approved or executed.

## Purpose

Make the existing synthetic lifecycle easier to reproduce and evaluate before
faculty-supervised research review. Preserve the Kafka architecture and the
separate healthcare preview. This plan does not authorize live use.

## Proposed scope

- Inventory the existing synthetic fixtures, commands and disposable services.
- Map each existing lifecycle check to its expected result and evidence.
- Document gaps between automated checks and independent review.
- Prepare a repeatable review sequence for restart, redelivery, partial
  publication and competing writes, subject to faculty approval.

## Excluded

No real patient or participant data, live notifications, dispatch, healthcare
integration, or changes to the deterministic decision boundary. No claim of
clinical readiness or independent verification from automated CI alone.

## Acceptance criteria

- Every proposed check names its fixture, expected outcome and evidence needed.
- Existing automated evidence is distinguished from checks not yet run.
- Review records identify the exact commit and environment.
- Unresolved failures and limitations remain visible.
- Scope and execution require faculty review before research verification.

## Dependencies

Use the [handoff](PHASE_1_HANDOFF.md), [review record](PHASE_1_REVIEW_RECORD.md)
and [consumer recovery note](storage/CONSUMER-RECOVERY.md). Use disposable
services and synthetic fixtures only. Do not install local SDKs to bypass
the agreed CI verification gate.

## Review gate

Agree the milestone scope before implementation. Record results in the
review record only after the corresponding checks have actually run.
