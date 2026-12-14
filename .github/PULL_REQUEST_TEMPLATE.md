## Summary

Describe the change and its user-visible effect.

Safety contract checks passing does not mean a security review passed; changes involving Gemini, network access, or user data still require human review.

## Verification

- [ ] Tests pass.
- [ ] `npm run check:safety` passes (for accident-detection backend changes).
- [ ] `npm run validate` was reviewed (for changes to sensor analysis or validation fixtures).

## Safety Review

Required for changes to `experiments/accident-detection/backend/`.

1. Does this change any path that could produce an external notification? Explain:
2. Does this change any confidence or severity value exposed to a user? Explain:
3. Does the fallback path still behave correctly for malformed model output and invalid sensor input? Describe the test:
4. Does this change the negative fixture set or metric definitions? Explain:

## Data and privacy

- [ ] No secrets, patient data, or real location data are included.
- [ ] Any changed data fields are documented and validated.
