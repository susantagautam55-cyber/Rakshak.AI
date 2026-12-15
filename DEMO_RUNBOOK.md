# Reproducible local demonstration

This runbook demonstrates the current educational simulation. It does not test real sensors, crash detection, participant data, or emergency response. Use rules-only mode for deterministic results; optional Gemini calls can consume API quota and may produce different results.

## Setup and checks

From the repository root:

```sh
cd experiments/accident-detection/backend
npm ci
npm test
npm run check:safety
npm run validate
```

The current fixed-fixture report should show 25 synthetic negatives, 4 HIGH/CRITICAL outcomes, 18 manual-review recommendations, and one constructed collision challenge. The validator exits nonzero if that pinned regression baseline changes. These values are not performance estimates.

For deterministic local rules, leave `GEMINI_API_KEY` and `GEMINI_MODEL` blank in the untracked root `.env` file. Do not paste credentials into a terminal recording or commit `.env`.

## Start the demo

In terminal 1, start the backend from `experiments/accident-detection/backend/`:

```sh
npm start
```

The expected startup log says `rules_only` and binds to `127.0.0.1:3000`. In terminal 2, from the repository root, serve the frontend:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000/experiments/accident-detection/frontend/`. Start simulated monitoring, select a scenario, and choose **Run demo analysis now** to skip the countdown. The collision-like snapshot should return a `CRITICAL` result marked as requiring manual review; no service is contacted. Canceling the countdown or stopping monitoring should send no analysis request.

For trace replay, open `http://localhost:8000/experiments/accident-detection/frontend/trace-replay.html`. Select a generated scenario, scrub or replay its charts, and optionally download its synthetic JSON. Selecting **Analyze synthetic pattern locally** explicitly posts that trace to `POST /analyze-sequence` and displays temporal features plus a pattern label. It does not report severity or run during playback. The endpoint accepts only the six known generated profiles' fixed descriptive metadata and strict simulated sample schema; it does not accept free-form user text. Every result is synthetic-only; the API does not persist the submitted sequence or contact services.

## Failure demonstrations

- **Cancel path:** Start simulated monitoring, start an event countdown, then cancel it. Confirm the UI returns without an analysis result.
- **Backend unavailable:** Stop terminal 1, run the demo analysis, and confirm the page reports “Analysis backend unavailable” rather than showing a severity result. Restart the backend before continuing.
- **Gemini unavailable:** With optional Gemini configured, the test suite simulates timeout, malformed JSON, and empty output. Each case must return the local rules fallback. Avoid live API calls during a recorded demonstration unless quota and external data handling have been reviewed.

Backend logs are JSON events with allowlisted fields such as event name, duration, severity, source, and error type. They deliberately exclude raw sensor payloads and identifiers. The browser demo does not persist readings.

## Suggested recording order

1. State that all displayed readings are constructed synthetic examples and the project is not an emergency service.
2. Show the safety boundary and the backend's loopback-only startup.
3. Demonstrate cancel, then one explicitly simulated analysis and its manual-review-only result.
4. Open trace replay and show a negative scenario and the constructed challenge without describing either as measured detector performance.
5. Show `npm test`, `npm run check:safety`, and `npm run validate`; call out that 4/25 negative fixtures currently produce HIGH/CRITICAL.

For research scope, current evidence, methodology constraints, and questions for faculty, use [`RESEARCH_BRIEF.md`](RESEARCH_BRIEF.md). A local demo is not evidence that a pilot is ready or permission to collect data.
