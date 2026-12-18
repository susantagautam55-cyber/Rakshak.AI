# Security Policy

Rakshak is a **pre-real-data, non-production student research prototype**. Do not submit real patient data, personal health information, API keys, credentials, or live location data in issues, pull requests, or security reports.

## Scope

In scope for private security reporting:

- **Static site & frontend demos** (`index.html`, `safety.html`, `research.html`, `data-privacy.html`, `experiments/accident-detection/frontend/`) — XSS, CSP bypasses, or unintended network/sensor access.
- **Local analysis backend** (`experiments/accident-detection/backend/`) — schema-validation bypasses, CORS bypasses, safety-contract bypasses, or denial-of-service defects.
- **Optional Gemini integration** — prompt/response handling issues that allow Gemini to bypass local fallback or safety bounds.

Out of scope:

- Live clinical, hospital, pharmacy, or emergency-dispatch use (none are supported or connected).
- Third-party infrastructure outside this repository.

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for a safety-boundary bypass, data-handling flaw, or exploitable bug.

Use [GitHub private vulnerability reporting](https://github.com/susantagautam55-cyber/Rakshak.AI/security/advisories/new) and include:

- The affected file or endpoint.
- Potential impact (especially any violation of `SAFETY_CONTRACT.md`).
- Safe, minimal reproduction steps using synthetic data only.

## Response Expectations

This repository is maintained by a student team prior to university faculty review, so triage is **best-effort**:

- **Initial acknowledgment:** typically within 7 days.
- **Fix / disclosure:** coordinated privately before any public write-up, with priority given to `SAFETY_CONTRACT.md` invariant bypasses.