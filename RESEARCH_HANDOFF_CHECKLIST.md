# Research handoff checklist

This checklist supports the simulated vehicle-motion research described in [PROBLEM_STATEMENT.md](PROBLEM_STATEMENT.md). It is a planning aid, not approval to collect data or deploy a detector.

## Available now

- [ ] Run the local demonstration using [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md).
- [ ] Record the commit SHA, Node.js version, and command outputs for each run.
- [ ] Report the fixed synthetic baseline separately from any future field-data results.
- [ ] Record the 25 negative fixtures, 4 HIGH/CRITICAL outcomes, and 18 manual-review recommendations as synthetic counts, not real-world rates.
- [ ] Note that the single constructed collision challenge does not establish recall.

## Faculty discussion

- [ ] Confirm the research question and whether the proposed comparison is feasible.
- [ ] Identify a candidate dataset and document its license, sensor modality, sampling rate, labels, and observation unit using [DATASET_SCREENING_CHECKLIST.md](DATASET_SCREENING_CHECKLIST.md).
- [ ] Confirm whether trip-, vehicle-, or participant-level grouping is possible.
- [ ] Agree on exclusions, metrics, uncertainty reporting, and held-out evaluation rules before inspecting held-out results.
- [ ] Determine whether institutional ethics review is required before any participant work.
- [ ] Review the optional external-model comparison and its data-sharing implications before any external submission.

## Evidence to retain

For each approved evaluation, record:

| Item | Record |
| --- | --- |
| Code | Commit SHA and dependency lockfile |
| Data | Source, version, license, and permitted use |
| Split | Grouping unit, split definition, and seed if applicable |
| Metrics | Confusion counts, denominators, uncertainty, review workload |
| Runtime | Hardware, software versions, latency measurement method |
| Limitations | Missing labels, exclusions, and generalization limits |

Do not mix generated fixtures with public or participant data. Do not claim real-world crash-detection performance from synthetic results. See [ROADMAP.md](ROADMAP.md) for scope and [PILOT_EXIT_CRITERIA.md](PILOT_EXIT_CRITERIA.md) for review gates.
