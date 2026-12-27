# Health Ecosystem Prototype — Shared Schema and API Contract

> **Implementation note:** A synthetic demo API and SQLite database exist in `backend/`. This document describes the intended contract; it is not proof of complete implementation or end-to-end verification. See the [developer guide](DEVELOPMENT.md) for setup and verification.
>
> **Status:** Synthetic demo prototype only (`is_simulated: true` on all records).  
> **Location in repo:** `experiments/health-ecosystem/schema.md`  
> **Boundary:** Separate from `experiments/accident-detection/` so existing tests, safety contracts, and research boundaries remain untouched. No live dispatch, real patient data, or real prescriptions.

## 1. Canonical Roles (One Name Everywhere)

| Role | Can Access | Cannot Access |
|---|---|---|
| `patient` | Own profile, own consent toggles, create ambulance/medicine/appointment requests, view/RSVP to blood donation events | Other patients' records, role-restricted approval/fulfillment actions |
| `doctor` | Consented patient summary (no unconsented fields), approve/decline prescription medicine orders & appointments | Orders/records where `consent.doctor_access` is `false`, ambulance/blood admin |
| `hospital` | Ambulance request queue (update status), create/update/close blood donation events & view RSVP counts | Private patient notes or unconsented medical history |
| `pharmacy` | **Doctor-approved** medicine orders only (item, quantity, delivery status, patient display label) | Pending/declined medicine orders, visit notes, blood group/allergies unless strictly required |

*(Use `doctor` everywhere—do not mix with `clinician` in new files.)*

## 2. Database Schema (SQLite — Zero Credit Card Required)

All IDs are UUID strings or opaque random IDs (`crypto.randomUUID()`). All timestamps are ISO-8601 UTC strings. Foreign keys enabled (`PRAGMA foreign_keys = ON`).

### `users`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID |
| `email` | `TEXT UNIQUE NOT NULL` | Lowercased & trimmed |
| `password_hash` | `TEXT NOT NULL` | `scrypt` / `bcrypt` hash (never plaintext) |
| `role` | `TEXT NOT NULL` | `CHECK (role IN ('patient','doctor','hospital','pharmacy'))` |
| `display_name` | `TEXT NOT NULL` | Max 80 chars |
| `is_simulated` | `INTEGER NOT NULL DEFAULT 1` | Always `1` in demo mode |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |

### `patient_profiles`
| Column | Type | Notes |
|---|---|---|
| `user_id` | `TEXT PRIMARY KEY` | FK → `users(id)` |
| `blood_group` | `TEXT` | e.g., `O+`, `A-` (optional) |
| `critical_allergies` | `TEXT` | JSON array string, bounded |
| `emergency_contact` | `TEXT` | Masked unless explicitly consented |
| `consent_doctor_access` | `INTEGER NOT NULL DEFAULT 0` | `0` = denied, `1` = allowed |
| `consent_hospital_emergency` | `INTEGER NOT NULL DEFAULT 0` | `0` = denied, `1` = allowed |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### `ambulance_requests`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID |
| `patient_id` | `TEXT NOT NULL` | FK → `users(id)` |
| `hospital_id` | `TEXT` | FK → `users(id)` (nullable until assigned) |
| `pickup_area` | `TEXT NOT NULL` | Max 120 chars (synthetic neighborhood/landmark only) |
| `note` | `TEXT` | Max 200 chars |
| `status` | `TEXT NOT NULL` | `pending` \| `dispatched` \| `arrived` \| `completed` \| `cancelled` |
| `is_simulated` | `INTEGER NOT NULL DEFAULT 1` | Always `1` in demo mode |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### `blood_events`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID |
| `hospital_id` | `TEXT NOT NULL` | FK → `users(id)` |
| `title` | `TEXT NOT NULL` | Max 100 chars |
| `location` | `TEXT NOT NULL` | Max 120 chars |
| `event_date` | `TEXT NOT NULL` | ISO-8601 date/time |
| `blood_groups_needed` | `TEXT NOT NULL` | JSON array string |
| `status` | `TEXT NOT NULL` | `open` \| `closed` |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |

### `blood_rsvps`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID |
| `event_id` | `TEXT NOT NULL` | FK → `blood_events(id)` |
| `patient_id` | `TEXT NOT NULL` | FK → `users(id)` |
| `status` | `TEXT NOT NULL` | `going` \| `cancelled` |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |
| *Unique constraint* | `(event_id, patient_id)` | Prevents duplicate RSVPs |

### `appointments`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID |
| `patient_id` | `TEXT NOT NULL` | FK → `users(id)` |
| `doctor_id` | `TEXT` | FK → `users(id)` |
| `reason` | `TEXT NOT NULL` | Max 200 chars |
| `preferred_date` | `TEXT NOT NULL` | ISO-8601 date |
| `status` | `TEXT NOT NULL` | `pending` \| `approved` \| `declined` \| `cancelled` |
| `doctor_note` | `TEXT` | Max 200 chars |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### `medicine_orders`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID |
| `patient_id` | `TEXT NOT NULL` | FK → `users(id)` |
| `doctor_id` | `TEXT` | FK → `users(id)` (set on doctor decision) |
| `pharmacy_id` | `TEXT` | FK → `users(id)` (set on fulfillment) |
| `item_name` | `TEXT NOT NULL` | Max 100 chars |
| `quantity` | `INTEGER NOT NULL` | `CHECK (quantity >= 1 AND quantity <= 20)` |
| `requires_doctor_approval` | `INTEGER NOT NULL DEFAULT 1` | Default `1` (strict safe default) |
| `status` | `TEXT NOT NULL` | `pending_doctor` \| `approved` \| `declined` \| `preparing` \| `out_for_delivery` \| `delivered` \| `cancelled` |
| `doctor_note` | `TEXT` | Max 200 chars |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### `audit_logs`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID |
| `actor_id` | `TEXT` | FK → `users(id)` (nullable for failed login) |
| `actor_role` | `TEXT NOT NULL` | Role or `anonymous` |
| `action` | `TEXT NOT NULL` | e.g., `AMBULANCE_CREATED`, `ORDER_APPROVED`, `CONSENT_DENIED` |
| `target_type` | `TEXT NOT NULL` | e.g., `medicine_order`, `patient_profile` |
| `target_id` | `TEXT` | Record UUID |
| `outcome` | `TEXT NOT NULL` | `ALLOWED` \| `DENIED` |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |

*(Never store passwords, session tokens, or raw sensitive payloads in `audit_logs`.)*

## 3. Shared API Route Contract

All endpoints live under `/api/v1` and return JSON: `{ ok: true, data: ... }` or `{ ok: false, error: "..." }`.

### Auth & Session
- `POST /api/v1/auth/register` — Public when `ALLOW_PUBLIC_REGISTER` is enabled (default; set `false` to return `403`). Creates account (rate-limited; in demo mode restrict or explicitly label role selection).
- `POST /api/v1/auth/login` — Public. Verifies password hash, sets `HttpOnly`, `SameSite=Lax` session cookie.
- `POST /api/v1/auth/logout` — Authenticated. Clears session.
- `GET  /api/v1/auth/me` — Authenticated. Returns `{ id, role, displayName, isSimulated }`.

### Patient Profile & Consent
- `GET   /api/v1/patients/me` — `patient` only.
- `PATCH /api/v1/patients/me/consent` — `patient` only. Updates `consent_doctor_access` / `consent_hospital_emergency` and logs audit event.
- `GET   /api/v1/patients/:id/summary` — `doctor` only, **only if `consent_doctor_access === 1`** (returns masked object or `403` + logs `DENIED`).

### Ambulance Requests
- `POST  /api/v1/ambulance-requests` — `patient` only.
- `GET   /api/v1/ambulance-requests` — `patient` (own only) or `hospital` (queue).
- `PATCH /api/v1/ambulance-requests/:id/status` — `hospital` only (strictly validated state transitions).

### Blood Donation Events
- `GET   /api/v1/blood-events` — Authenticated (all roles).
- `POST  /api/v1/blood-events` — `hospital` only.
- `PATCH /api/v1/blood-events/:id` — `hospital` only (owner hospital).
- `POST  /api/v1/blood-events/:id/rsvp` — `patient` only.
- `DELETE /api/v1/blood-events/:id/rsvp` — `patient` only.

### Appointments
- `POST  /api/v1/appointments` — `patient` only.
- `GET   /api/v1/appointments` — `patient` (own) or `doctor` (assigned/pending).
- `PATCH /api/v1/appointments/:id/decision` — `doctor` only (`approved` | `declined`).

### Medicine Orders
- `POST  /api/v1/medicine-orders` — `patient` only (creates `pending_doctor`).
- `GET   /api/v1/medicine-orders` — `patient` (own), `doctor` (`pending_doctor` / decided), `pharmacy` (`approved`, `preparing`, `out_for_delivery`, `delivered` **only**).
- `PATCH /api/v1/medicine-orders/:id/doctor-decision` — `doctor` only (`approved` | `declined`).
- `PATCH /api/v1/medicine-orders/:id/fulfillment` — `pharmacy` only (must already be `approved` or later).

## 4. Security Checklist (Blocking Classic "Vibe-Coded" Pitfalls)

- [ ] **Server-side RBAC on every route** — hiding a button in HTML is never authorization.
- [ ] **Ownership checks (blocks IDOR)** — `patient` can only read/cancel their own rows; `hospital` can only edit its own events.
- [ ] **Strict state-transition checks** — `pharmacy` cannot mark a `pending_doctor` order as `delivered`.
- [ ] **Hashed passwords** — `crypto.scrypt` with random per-user salt and `crypto.timingSafeEqual` (or `bcrypt`).
- [ ] **Safe sessions** — random opaque token or signed JWT stored in `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production); secrets strictly in `.env`.
- [ ] **Parameterized SQL queries only** — never concatenate user input into SQL strings.
- [ ] **Input validation & size limits** — allowlist fields, cap strings (e.g. 200 chars), reject invalid enums/quantities, `express.json({ limit: '50kb' })`.
- [ ] **XSS protection** — render user text with `textContent` (never `innerHTML` on untrusted input) + `helmet` headers (CSP).
- [ ] **Rate limiting** — tighter cap on `/auth/login` and `/auth/register` to block brute-force attempts.
- [ ] **CORS allowlist** — explicit allowed origins only (no wildcard `*` with credentials).
- [ ] **Safe errors** — return clean generic error messages to clients; never leak stack traces or DB internals.
- [ ] **Audit trail** — log allowed & denied sensitive actions without storing secrets or raw medical text.