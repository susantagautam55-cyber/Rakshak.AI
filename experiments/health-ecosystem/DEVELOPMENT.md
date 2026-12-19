# Health ecosystem prototype: developer guide

## Scope

The health ecosystem directory contains a synthetic workflow UI and a proposed shared schema. It is separate from the accident-detection research backend. The repository does not currently include the health API implementation described by the frontend; the accident-detection server is not a substitute for it.

## Entry points

- `frontend/index.html`: demo sign-in.
- `frontend/patient.html`: profile, consent and request workflows.
- `frontend/doctor.html`: patient summary and review workflows.
- `frontend/hospital.html`: simulated request queue and blood events.
- `frontend/pharmacy.html`: simulated fulfillment queue.

All pages are relative to `experiments/health-ecosystem/`. The JavaScript client uses same-origin `/api/v1` routes. Serving these files with a static server alone does not provide the API. A matching backend and demo accounts are required for interactive workflows.

## Integration handoff

1. Implement the API against the contract in [schema.md](schema.md), using synthetic records only.
2. Confirm request and response fields against each client module in `frontend/js/`.
3. Serve the frontend and API on the same origin, or explicitly design a development proxy.
4. Exercise each role with fictional accounts and record expected versus actual behavior.
5. Verify consent changes, empty queues, failed requests and status transitions in an isolated demo environment.

## Known limitations

- No real patient data, prescriptions, dispatch or provider integrations.
- The public concept website is separate from this prototype.
- The doctor view currently uses a fixed demo patient identifier; the backend must provide a matching fictional fixture or the view will not show a summary.
- Browser UI and API integration have not been verified end to end in this repository.

See the root [ROADMAP.md](../../ROADMAP.md) for the distinction between current research and future connected-care work.
