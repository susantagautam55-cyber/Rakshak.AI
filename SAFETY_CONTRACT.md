# Rakshak safety contract

This contract applies to the website and the accident-detection experiment. It is an engineering guardrail for a learning prototype, not evidence that the system is safe or ready for real-world use.

## Invariants

1. `POST /analyze` accepts only `schema_version: 1` readings marked `is_simulated: true`. `POST /analyze-sequence` accepts only the strict version-1 synthetic sequence schema marked `is_simulated: true`. Neither endpoint accepts real hardware readings.
2. Every user-facing confidence score is tagged `confidenceContext: "demonstration_only"`. It is an uncalibrated heuristic or model estimate—not a probability, diagnosis, or measure of real-world risk.
3. Snapshot analysis may recommend manual review only. Sequence analysis returns descriptive synthetic pattern labels only. Both endpoints report `automatedDispatch: false` and `notificationSent: false`; sequence analysis also reports `dataPersisted: false`. Neither endpoint may send SMS, WhatsApp, emergency calls, pages, or other external alerts.
4. Gemini is optional and receives only validated, derived values from simulated sensor readings. It must not receive patient records, names, contact details, or location. Its output is untrusted, schema-validated, and falls back to local rules when invalid or unavailable.
5. No prototype page may claim that an emergency service was contacted, that help is on the way, or that a medical profile is active.
6. Both analysis endpoints are local-demo-only. Browser origins default to `http://localhost:8000` and `http://127.0.0.1:8000` and can be configured with `CORS_ALLOWED_ORIGINS`; this is not authentication or authorization. The backend binds to loopback by default. Sequence requests are capped at 256 KB and 30 requests per 15 minutes.
7. Browser monitoring is synthetic and begins only after the user activates it. It must not access physical device sensor APIs, run event detection over the synthetic signal, or send periodic readings to the backend. A selected demo event is submitted only after the user explicitly starts its simulation.
8. The sequence replay's retry queue may hold only strictly shaped generated synthetic traces, keeps at most eight entries in page memory, and never writes to localStorage, IndexedDB, or a server-side store. A queued trace is retried only after the browser reports connectivity; page reload discards it. Public and participant data must not be relabeled as simulated or submitted through this queue.

## Enforcement

`experiments/accident-detection/backend/check-safety-contract.js` checks the machine-readable `safety-contract.json`. CI runs it alongside the unit tests and sensor scenarios. The scanner checks known messaging SDKs/actions, hard-coded emergency-service endpoints, browser device-sensor APIs, and required API safety markers.

Static scanning cannot prove the absence of every unsafe behavior. Any change affecting sensor inputs, severity/confidence, Gemini, external network requests, user data, or notifications still needs human safety review. Do not enable live alerts in this prototype.
