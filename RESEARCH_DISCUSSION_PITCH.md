---
marp: true
theme: default
paginate: true
---

# Rakshak.AI
## A safe, reproducible vehicle-motion research prototype

**Student research discussion draft · December 2026**

**Research question:** Can temporal features separate constructed impact-like sequences from benign vehicle motion?

**Simulation only:** Not a crash detector or emergency service. No live sensing or dispatch; human data requires institutional review.

---

# 1 · Architecture

**Sequence path**

Seeded synthetic trace → SVG replay → explicit submit → strict simulated-only API → world-frame features → pattern label only

The bounded retry queue holds up to eight generated traces in memory; no browser storage.

**Separate snapshot path:** simulated reading → local rules / optional Gemini → manual-review-only result.

Neither path dispatches, notifies, or persists data.

Snapshot/Gemini demo remains a separate path. Gemini is not used by sequence analysis.

---

# 2 · Orientation-aware features

- Convert device-frame acceleration using the supplied Euler orientation.
- Subtract the median first-second baseline from each world-frame axis.
- Report peak dynamic acceleration and jerk (magnitude of acceleration change per unit time).
- Compare orientation with relative rotation angle, not raw Euler differences.
- Plot acceleration magnitude, speed, and orientation on aligned time axes.

These are math features with explicit assumptions, not validated sensor fusion.

---

# 3 · What is tested today

- Six authored synthetic profiles: normal, hard brake, pothole, pothole + brake, phone drop, staged impact.
- 600 seed/rate/duration variations check generator consistency.
- Unit tests cover gravity-like baseline removal and queue/network edge cases.
- API tests cover malformed, oversized, and rate-limited sequence requests.
- CI safety checks preserve the no-dispatch and simulated-only contract.

**Synthetic regression coverage is not independent evaluation.**

---

# 4 · Results — and what they do not mean

| Synthetic/software observation | Result |
|---|---:|
| Generated sequence patterns | 6/6 expected |
| Randomized generator variations | 600/600 expected |
| Snapshot HIGH/CRITICAL on fixed negatives | 4/25 |
| Snapshot manual-review recommendations | 18/25 |
| Local 50 Hz / 30 s rule timing | 1.192 ms median; 3.592 ms p95 |

No measured real-world false-positive rate, recall, or device-speed guarantee.

---

# 5 · Public-data gate

**No public-data benchmark is claimed yet.**

Before an adapter is written, verify:

1. authoritative source and reuse license
2. CSV fields, units, sample rate, and device frame
3. ground-truth meaning (road anomaly vs. phone drop)
4. trip/person identifiers for leakage-resistant splitting
5. exposure duration for a false-alarm rate

A fall-with-phone dataset is not a phone-drop dataset. Real traces stay out of the simulated API.

---

# 6 · Evaluation method before public-data claims

1. Verify source, license, labels, fields, units, and sample rate.
2. Keep public traces in a separate offline format; never use the simulated endpoint.
3. Split by trip, vehicle, or person before windowing.
4. Predefine event criteria, exclusions, exposure denominator, and uncertainty.
5. Report sample counts and limitations; do not infer performance from synthetic tests.

No public dataset has passed this provenance and label review yet.

---

# 7 · Safety and research readiness

- No human data has been collected.
- The protocol is a discussion draft, not approval from a research ethics committee or authority.
- No induced crash, hard braking, swerving, or phone handling while driving.
- Any future study needs a faculty supervisor, the required research ethics review and written approval or clearance, approved consent materials, and secure handling.
- No participant or public trace is sent to Gemini or emergency services.

---

# 8 · What I am asking from a faculty adviser

- Help identify an appropriate faculty mentor and research question.
- Review whether a public dataset can support the proposed labels and split.
- Advise whether this work fits an available student research, innovation, or entrepreneurship opportunity.
- Recommend a safe, staged plan for reproducible evaluation.
- Guide the required institutional review before any data collection.

**No request to approve deployment or begin field collection.**

---

# 9 · Next step

**Freeze feature scope; review data provenance and methodology with an adviser.**

If a suitable public dataset is verified:

1. document source/license and write a separate offline adapter
2. freeze labels, split, and metrics
3. run a held-out evaluation and report limitations

Until then, keep reporting synthetic results as synthetic.

**Project:** `susantagautam55-cyber/Rakshak.AI`
