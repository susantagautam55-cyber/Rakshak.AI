# Dataset screening checklist

Status: planning template only. No dataset has been selected, downloaded or
imported. Any candidate requires faculty adviser review and confirmation of the applicable data-access terms and research ethics requirements before access or use.

Use one completed copy per candidate dataset. Record evidence and rejection
reasons; do not mark a field as satisfied without supporting documentation.

## Candidate details

| Field | Record |
| --- | --- |
| Dataset name and version | |
| Source and maintainers | |
| License and reuse terms | |
| Access method and restrictions | |
| Relevant publications or documentation | |
| Reviewer and review date | |

## Research fit

| Question | Record |
| --- | --- |
| What would this dataset help evaluate? | |
| Which sensor modalities and units are included? | |
| What is the sampling rate and timestamp source? | |
| How are events or labels defined? | |
| Who produced the labels and how were they verified? | |
| What is the unit of observation: trip, vehicle or participant? | |
| Which identifiers are available for grouping and leakage checks? | |
| What time period, geography and population are covered? | |
| What known confounders or missing segments exist? | |
| What limitations would remain after using it? | |

## Approval and handling gates

- [ ] The license permits the proposed research use.
- [ ] The adviser has confirmed the dataset fits the research question.
- [ ] Grouping fields support a leak-resistant train and test split.
- [ ] No participant or restricted data is accessed before the responsible institution or ethics committee has confirmed the required review, approval, or written exemption/waiver where applicable.
- [ ] Storage, access, retention and deletion rules are documented.
- [ ] Preprocessing is reproducible and does not mix generated fixtures with
  real data without a recorded distinction.
- [ ] Evaluation metrics, exclusions and acceptance rules are frozen before
  inspecting held-out results.
- [ ] Rejection or deferral reasons are recorded when a candidate is unsuitable.

## Decision

- Decision: pending
- Approved scope:
- Conditions or follow-up actions:
- Recorded by and date:

See [RESEARCH_HANDOFF_CHECKLIST.md](RESEARCH_HANDOFF_CHECKLIST.md),
[DATA_COLLECTION_PROTOCOL.md](DATA_COLLECTION_PROTOCOL.md) and
[PILOT_EXIT_CRITERIA.md](PILOT_EXIT_CRITERIA.md) for the surrounding gates.
