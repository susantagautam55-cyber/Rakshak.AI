# Contributing to Rakshak

Rakshak is an early learning project. Contributions should keep the distinction between the care-network vision and the non-production accident-detection experiment clear.

## Before opening a pull request

- Run the accident-detection tests and safety-contract check from `experiments/accident-detection/backend/`.
- Keep API keys, personal information, and real location data out of source, tests, and logs.
- Do not add live emergency notifications, dispatch, patient records, or provider integrations.
- For changes to the sensor payload, update its validation tests and `HARDWARE_INTERFACE.md`.

Every pull request that changes `experiments/accident-detection/backend/` must answer the Safety Review questions in the pull-request template. Reviewers should not merge until the answers and test results are clear.

## Safety Review questions

1. Does this change any path that could produce an external notification?
2. Does this change any confidence or severity value exposed to a user?
3. Does the fallback path still behave correctly for malformed model output and invalid sensor input?

If a change would enable an external alert or use real patient/device data, stop and get qualified safety, privacy, legal, and operational review before implementation.
