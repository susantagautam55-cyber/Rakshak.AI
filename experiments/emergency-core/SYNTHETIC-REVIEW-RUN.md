# Synthetic review run procedure

Proposed procedure for a faculty-approved review. No independent run has
been completed by this document.

## Before a session

1. Agree the scope, reviewer and disposable environment with the adviser.
2. Record the exact commit and fixture versions in the
   [review record](PHASE_1_REVIEW_RECORD.md).
3. Identify the applicable workflow commands and expected results from the
   repository at that commit. Do not assume a CI pass covers other cases.
4. Confirm that inputs are synthetic and no live integrations are enabled.

## During a session

- Follow the approved scope and record commands and service versions.
- Record expected and observed outcomes separately for each run.
- Retain evidence of failures and blocked checks. Do not overwrite earlier
  results when repeating a run.
- Stop if the environment or inputs fall outside the approved scope.

## After a session

Compare observations with the [evidence map](SYNTHETIC-EVIDENCE-MAP.md).
Record limitations, unresolved findings and follow-up owners in the review
record. Ask the reviewer to record the decision separately from test results.

Automated CI results are not independent faculty verification. This
procedure does not authorize real patient data, live notifications, dispatch
or healthcare integration.
