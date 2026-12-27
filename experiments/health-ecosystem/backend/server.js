const path = require("path");
const crypto = require("crypto");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");

const { db, cleanupExpiredSessions } = require("./db");
const {
  VALID_BLOOD_GROUPS,
  SESSION_COOKIE_NAME,
  cleanText,
  normalizeEmail,
  isValidEmail,
  isValidIsoDate,
  isStrongEnoughPassword,
  hashPassword,
  verifyPassword,
  createSession,
  revokeSession,
  getUserFromToken,
  writeAudit,
  parseBloodGroups
} = require("./security");

const app = express();

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || "127.0.0.1";
const APP_MODE = cleanText(process.env.APP_MODE || "synthetic_demo", 40);
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true";
const SESSION_TTL_HOURS = Math.max(1, Math.min(72, Number(process.env.SESSION_TTL_HOURS || 24)));
const ALLOW_PUBLIC_REGISTER = !["false", "0", "no", "off"].includes(
  String(process.env.ALLOW_PUBLIC_REGISTER ?? "true").trim().toLowerCase()
);

// CORS_ALLOWED_ORIGINS is the documented name; ALLOWED_ORIGINS is kept for older local configs.
const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS ?? process.env.ALLOWED_ORIGINS;
const allowedOrigins = (configuredOrigins || `http://127.0.0.1:${PORT},http://localhost:${PORT}`)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    }
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true
  })
);

app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Too many auth attempts. Please wait and try again." }
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Too many requests. Slow down." }
});

app.use("/api/v1", apiLimiter);

function ok(res, data, status = 200) {
  return res.status(status).json({ ok: true, data });
}

function fail(res, error, status = 400) {
  return res.status(status).json({ ok: false, error });
}

function setSessionCookie(res, rawToken, expiresAt) {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: COOKIE_SECURE,
    path: "/",
    expires: expiresAt
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: COOKIE_SECURE,
    path: "/"
  });
}

function requireAuth(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  const user = getUserFromToken(token);
  if (!user) return fail(res, "Authentication required.", 401);
  req.user = user;
  req.sessionToken = token;
  return next();
}

function requireRole(...roles) {
  const allowed = new Set(roles);
  return (req, res, next) => {
    if (!req.user) return fail(res, "Authentication required.", 401);
    if (!allowed.has(req.user.role)) {
      writeAudit({
        actorId: req.user.id,
        actorRole: req.user.role,
        action: "ROLE_CHECK",
        targetType: "endpoint",
        targetId: req.path,
        outcome: "DENIED"
      });
      return fail(res, "Forbidden for your role.", 403);
    }
    return next();
  };
}

function safeParseJsonArray(raw) {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed.map((v) => cleanText(String(v), 60)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function formatProfile(row) {
  return {
    user_id: row.user_id,
    blood_group: row.blood_group || null,
    critical_allergies: safeParseJsonArray(row.critical_allergies),
    emergency_contact: row.emergency_contact || "",
    consent_doctor_access: Boolean(row.consent_doctor_access),
    consent_hospital_emergency: Boolean(row.consent_hospital_emergency),
    updated_at: row.updated_at
  };
}

function ensurePatientProfile(userId) {
  let row = db.prepare("SELECT * FROM patient_profiles WHERE user_id = ?").get(userId);
  if (!row) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO patient_profiles (user_id, blood_group, critical_allergies, emergency_contact, consent_doctor_access, consent_hospital_emergency, updated_at)
      VALUES (?, NULL, '[]', '', 0, 0, ?)
    `).run(userId, now);
    row = db.prepare("SELECT * FROM patient_profiles WHERE user_id = ?").get(userId);
  }
  return row;
}

// Health check
app.get("/api/v1/health", (_req, res) => {
  ok(res, { status: "ok", mode: APP_MODE, is_simulated: true });
});

// Auth routes
app.post("/api/v1/auth/register", authLimiter, (req, res) => {
  if (!ALLOW_PUBLIC_REGISTER) {
    writeAudit({
      actorId: null,
      actorRole: "anonymous",
      action: "REGISTER",
      targetType: "user",
      targetId: null,
      outcome: "DENIED"
    });
    return fail(res, "Public registration is disabled.", 403);
  }

  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || "");
  const displayName = cleanText(req.body?.display_name || "", 80);

  if (!isValidEmail(email)) return fail(res, "Valid email is required.", 400);
  if (!isStrongEnoughPassword(password)) return fail(res, "Password must be 10–128 characters.", 400);
  if (!displayName) return fail(res, "Display name is required.", 400);

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return fail(res, "An account with this email already exists.", 409);

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.transaction(() => {
    db.prepare(`
      INSERT INTO users (id, email, password_hash, role, display_name, is_simulated, created_at)
      VALUES (?, ?, ?, 'patient', ?, 1, ?)
    `).run(userId, email, passwordHash, displayName, now);

    db.prepare(`
      INSERT INTO patient_profiles (user_id, blood_group, critical_allergies, emergency_contact, consent_doctor_access, consent_hospital_emergency, updated_at)
      VALUES (?, NULL, '[]', '', 0, 0, ?)
    `).run(userId, now);
  })();

  const { rawToken, expiresAt } = createSession(userId, SESSION_TTL_HOURS);
  setSessionCookie(res, rawToken, expiresAt);

  writeAudit({
    actorId: userId,
    actorRole: "patient",
    action: "REGISTER",
    targetType: "user",
    targetId: userId,
    outcome: "ALLOWED"
  });

  return ok(
    res,
    { id: userId, email, role: "patient", display_name: displayName, is_simulated: true },
    201
  );
});

app.post("/api/v1/auth/login", authLimiter, (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || "");

  if (!isValidEmail(email) || !password) {
    return fail(res, "Invalid email or password.", 401);
  }

  const user = db
    .prepare("SELECT id, email, password_hash, role, display_name, is_simulated FROM users WHERE email = ?")
    .get(email);

  if (!user || !verifyPassword(password, user.password_hash)) {
    writeAudit({
      actorId: user?.id || null,
      actorRole: user?.role || "anonymous",
      action: "LOGIN",
      targetType: "user",
      targetId: user?.id || null,
      outcome: "DENIED"
    });
    return fail(res, "Invalid email or password.", 401);
  }

  const { rawToken, expiresAt } = createSession(user.id, SESSION_TTL_HOURS);
  setSessionCookie(res, rawToken, expiresAt);

  writeAudit({
    actorId: user.id,
    actorRole: user.role,
    action: "LOGIN",
    targetType: "user",
    targetId: user.id,
    outcome: "ALLOWED"
  });

  return ok(res, {
    id: user.id,
    email: user.email,
    role: user.role,
    display_name: user.display_name,
    is_simulated: Boolean(user.is_simulated)
  });
});

app.post("/api/v1/auth/logout", (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  const user = getUserFromToken(token);
  revokeSession(token);
  clearSessionCookie(res);

  if (user) {
    writeAudit({
      actorId: user.id,
      actorRole: user.role,
      action: "LOGOUT",
      targetType: "session",
      targetId: user.id,
      outcome: "ALLOWED"
    });
  }

  return ok(res, { logged_out: true });
});

app.get("/api/v1/auth/me", requireAuth, (req, res) => {
  return ok(res, req.user);
});

// Patient profile & consent
app.get("/api/v1/patient/profile", requireAuth, requireRole("patient"), (req, res) => {
  const row = ensurePatientProfile(req.user.id);
  return ok(res, formatProfile(row));
});

app.put("/api/v1/patient/profile", requireAuth, requireRole("patient"), (req, res) => {
  const current = ensurePatientProfile(req.user.id);

  let bloodGroup = current.blood_group;
  if (req.body?.blood_group !== undefined) {
    const rawBg = cleanText(String(req.body.blood_group || ""), 6).toUpperCase();
    if (rawBg === "") {
      bloodGroup = null;
    } else if (VALID_BLOOD_GROUPS.has(rawBg)) {
      bloodGroup = rawBg;
    } else {
      return fail(res, "Invalid blood group.", 400);
    }
  }

  let allergies = safeParseJsonArray(current.critical_allergies);
  if (req.body?.critical_allergies !== undefined) {
    const list = Array.isArray(req.body.critical_allergies)
      ? req.body.critical_allergies
      : typeof req.body.critical_allergies === "string"
        ? req.body.critical_allergies.split(",")
        : [];
    allergies = [...new Set(list.map((v) => cleanText(String(v), 60)).filter(Boolean))].slice(0, 12);
  }

  const emergencyContact =
    req.body?.emergency_contact !== undefined
      ? cleanText(req.body.emergency_contact, 120)
      : current.emergency_contact;

  const consentDoctor =
    req.body?.consent_doctor_access !== undefined
      ? (req.body.consent_doctor_access ? 1 : 0)
      : current.consent_doctor_access;

  const consentHospital =
    req.body?.consent_hospital_emergency !== undefined
      ? (req.body.consent_hospital_emergency ? 1 : 0)
      : current.consent_hospital_emergency;

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE patient_profiles
    SET blood_group = ?, critical_allergies = ?, emergency_contact = ?,
        consent_doctor_access = ?, consent_hospital_emergency = ?, updated_at = ?
    WHERE user_id = ?
  `).run(bloodGroup, JSON.stringify(allergies), emergencyContact, consentDoctor, consentHospital, now, req.user.id);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: "UPDATE_PROFILE_CONSENT",
    targetType: "patient_profile",
    targetId: req.user.id,
    outcome: "ALLOWED"
  });

  return ok(res, formatProfile(db.prepare("SELECT * FROM patient_profiles WHERE user_id = ?").get(req.user.id)));
});

app.get("/api/v1/patients/:patientId/summary", requireAuth, requireRole("patient", "doctor", "hospital"), (req, res) => {
  const targetId = cleanText(req.params.patientId, 64);
  const patient = db
    .prepare("SELECT id, display_name, is_simulated FROM users WHERE id = ? AND role = 'patient'")
    .get(targetId);

  if (!patient) return fail(res, "Patient not found.", 404);

  const profile = ensurePatientProfile(targetId);

  if (req.user.role === "patient" && req.user.id !== targetId) {
    writeAudit({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "READ_PATIENT_SUMMARY",
      targetType: "patient_profile",
      targetId,
      outcome: "DENIED"
    });
    return fail(res, "Cannot view another patient's summary.", 403);
  }

  if (req.user.role === "doctor" && !profile.consent_doctor_access) {
    writeAudit({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "READ_PATIENT_SUMMARY",
      targetType: "patient_profile",
      targetId,
      outcome: "DENIED"
    });
    return fail(res, "Patient has not granted doctor access consent.", 403);
  }

  if (req.user.role === "hospital" && !profile.consent_hospital_emergency) {
    writeAudit({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: "READ_PATIENT_SUMMARY",
      targetType: "patient_profile",
      targetId,
      outcome: "DENIED"
    });
    return fail(res, "Patient has not granted hospital emergency consent.", 403);
  }

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: "READ_PATIENT_SUMMARY",
    targetType: "patient_profile",
    targetId,
    outcome: "ALLOWED"
  });

  return ok(res, {
    patient_id: patient.id,
    display_name: patient.display_name,
    is_simulated: Boolean(patient.is_simulated),
    blood_group: profile.blood_group || null,
    critical_allergies: safeParseJsonArray(profile.critical_allergies),
    emergency_contact: profile.emergency_contact || "",
    updated_at: profile.updated_at
  });
});

// Ambulance requests (simulated only)
const AMBULANCE_TRANSITIONS = {
  pending: new Set(["dispatched", "cancelled"]),
  dispatched: new Set(["arrived", "cancelled"]),
  arrived: new Set(["completed"]),
  completed: new Set(),
  cancelled: new Set()
};

app.get("/api/v1/ambulance-requests", requireAuth, requireRole("patient", "hospital"), (req, res) => {
  const rows =
    req.user.role === "patient"
      ? db.prepare(`
          SELECT a.*, u.display_name AS patient_name
          FROM ambulance_requests a
          JOIN users u ON u.id = a.patient_id
          WHERE a.patient_id = ?
          ORDER BY a.created_at DESC
        `).all(req.user.id)
      : db.prepare(`
          SELECT a.*, u.display_name AS patient_name
          FROM ambulance_requests a
          JOIN users u ON u.id = a.patient_id
          ORDER BY a.created_at DESC
        `).all();

  return ok(
    res,
    rows.map((r) => ({ ...r, is_simulated: Boolean(r.is_simulated) }))
  );
});

app.post("/api/v1/ambulance-requests", requireAuth, requireRole("patient"), (req, res) => {
  const pickupArea = cleanText(req.body?.pickup_area || "", 120);
  const note = cleanText(req.body?.note || "", 200);

  if (!pickupArea) return fail(res, "Pickup area is required.", 400);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO ambulance_requests (id, patient_id, hospital_id, pickup_area, note, status, is_simulated, created_at, updated_at)
    VALUES (?, ?, NULL, ?, ?, 'pending', 1, ?, ?)
  `).run(id, req.user.id, pickupArea, note, now, now);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: "CREATE_AMBULANCE_REQUEST",
    targetType: "ambulance_request",
    targetId: id,
    outcome: "ALLOWED"
  });

  const created = db.prepare(`
    SELECT a.*, u.display_name AS patient_name
    FROM ambulance_requests a
    JOIN users u ON u.id = a.patient_id
    WHERE a.id = ?
  `).get(id);

  return ok(res, { ...created, is_simulated: Boolean(created.is_simulated), automatedDispatch: false }, 201);
});

app.patch("/api/v1/ambulance-requests/:id/status", requireAuth, requireRole("patient", "hospital"), (req, res) => {
  const id = cleanText(req.params.id, 64);
  const nextStatus = cleanText(req.body?.status || "", 20).toLowerCase();

  const existing = db.prepare("SELECT * FROM ambulance_requests WHERE id = ?").get(id);
  if (!existing) return fail(res, "Ambulance request not found.", 404);

  if (req.user.role === "patient") {
    if (existing.patient_id !== req.user.id) return fail(res, "Forbidden.", 403);
    if (nextStatus !== "cancelled" || existing.status !== "pending") {
      return fail(res, "Patients can only cancel pending requests.", 409);
    }
  } else if (!AMBULANCE_TRANSITIONS[existing.status]?.has(nextStatus)) {
    return fail(res, `Invalid transition from ${existing.status} to ${nextStatus}.`, 409);
  }

  const now = new Date().toISOString();
  const hospitalId = req.user.role === "hospital" ? req.user.id : existing.hospital_id;

  db.prepare(`
    UPDATE ambulance_requests
    SET status = ?, hospital_id = ?, updated_at = ?
    WHERE id = ?
  `).run(nextStatus, hospitalId, now, id);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: `AMBULANCE_${nextStatus.toUpperCase()}`,
    targetType: "ambulance_request",
    targetId: id,
    outcome: "ALLOWED"
  });

  const updated = db.prepare(`
    SELECT a.*, u.display_name AS patient_name
    FROM ambulance_requests a
    JOIN users u ON u.id = a.patient_id
    WHERE a.id = ?
  `).get(id);

  return ok(res, { ...updated, is_simulated: Boolean(updated.is_simulated) });
});

// Blood donation events & RSVPs
app.get("/api/v1/blood-events", requireAuth, (req, res) => {
  const events = db.prepare(`
    SELECT e.*, u.display_name AS hospital_name,
      (SELECT COUNT(*) FROM blood_rsvps r WHERE r.event_id = e.id AND r.status = 'going') AS going_count
    FROM blood_events e
    JOIN users u ON u.id = e.hospital_id
    ORDER BY e.event_date ASC, e.created_at DESC
  `).all();

  let myRsvps = new Map();
  if (req.user.role === "patient") {
    const rows = db.prepare("SELECT event_id, status FROM blood_rsvps WHERE patient_id = ?").all(req.user.id);
    myRsvps = new Map(rows.map((r) => [r.event_id, r.status]));
  }

  return ok(
    res,
    events.map((e) => ({
      ...e,
      blood_groups_needed: safeParseJsonArray(e.blood_groups_needed),
      my_rsvp: myRsvps.get(e.id) || null
    }))
  );
});

app.post("/api/v1/blood-events", requireAuth, requireRole("hospital"), (req, res) => {
  const title = cleanText(req.body?.title || "", 100);
  const location = cleanText(req.body?.location || "", 120);
  const eventDate = cleanText(req.body?.event_date || "", 20);
  const groups = parseBloodGroups(req.body?.blood_groups_needed);

  if (!title || !location) return fail(res, "Title and location are required.", 400);
  if (!isValidIsoDate(eventDate)) return fail(res, "Event date must be YYYY-MM-DD.", 400);
  if (groups.length === 0) return fail(res, "Select at least one valid blood group.", 400);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO blood_events (id, hospital_id, title, location, event_date, blood_groups_needed, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
  `).run(id, req.user.id, title, location, eventDate, JSON.stringify(groups), now);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: "CREATE_BLOOD_EVENT",
    targetType: "blood_event",
    targetId: id,
    outcome: "ALLOWED"
  });

  const created = db.prepare("SELECT * FROM blood_events WHERE id = ?").get(id);
  return ok(res, { ...created, blood_groups_needed: groups, going_count: 0, hospital_name: req.user.display_name }, 201);
});

app.patch("/api/v1/blood-events/:id/status", requireAuth, requireRole("hospital"), (req, res) => {
  const id = cleanText(req.params.id, 64);
  const nextStatus = cleanText(req.body?.status || "", 20).toLowerCase();
  if (nextStatus !== "open" && nextStatus !== "closed") return fail(res, "Invalid status.", 400);

  const existing = db.prepare("SELECT * FROM blood_events WHERE id = ?").get(id);
  if (!existing) return fail(res, "Blood event not found.", 404);
  if (existing.hospital_id !== req.user.id) return fail(res, "Forbidden.", 403);

  db.prepare("UPDATE blood_events SET status = ? WHERE id = ?").run(nextStatus, id);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: `BLOOD_EVENT_${nextStatus.toUpperCase()}`,
    targetType: "blood_event",
    targetId: id,
    outcome: "ALLOWED"
  });

  const updated = db.prepare("SELECT * FROM blood_events WHERE id = ?").get(id);
  return ok(res, { ...updated, blood_groups_needed: safeParseJsonArray(updated.blood_groups_needed) });
});

app.post("/api/v1/blood-events/:id/rsvp", requireAuth, requireRole("patient"), (req, res) => {
  const eventId = cleanText(req.params.id, 64);
  const status = cleanText(req.body?.status || "going", 20).toLowerCase();
  if (status !== "going" && status !== "cancelled") return fail(res, "RSVP status must be going or cancelled.", 400);

  const ev = db.prepare("SELECT * FROM blood_events WHERE id = ?").get(eventId);
  if (!ev) return fail(res, "Blood event not found.", 404);
  if (ev.status !== "open" && status === "going") return fail(res, "This blood event is closed.", 409);

  const existing = db
    .prepare("SELECT id FROM blood_rsvps WHERE event_id = ? AND patient_id = ?")
    .get(eventId, req.user.id);

  if (existing) {
    db.prepare("UPDATE blood_rsvps SET status = ? WHERE id = ?").run(status, existing.id);
  } else {
    db.prepare(`
      INSERT INTO blood_rsvps (id, event_id, patient_id, status, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), eventId, req.user.id, status, new Date().toISOString());
  }

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: `BLOOD_RSVP_${status.toUpperCase()}`,
    targetType: "blood_event",
    targetId: eventId,
    outcome: "ALLOWED"
  });

  const count = db
    .prepare("SELECT COUNT(*) AS cnt FROM blood_rsvps WHERE event_id = ? AND status = 'going'")
    .get(eventId).cnt;

  return ok(res, { event_id: eventId, status, going_count: count });
});

// Appointments
app.get("/api/v1/appointments", requireAuth, requireRole("patient", "doctor"), (req, res) => {
  const rows =
    req.user.role === "patient"
      ? db.prepare(`
          SELECT a.*, u.display_name AS patient_name
          FROM appointments a
          JOIN users u ON u.id = a.patient_id
          WHERE a.patient_id = ?
          ORDER BY a.created_at DESC
        `).all(req.user.id)
      : db.prepare(`
          SELECT a.*, u.display_name AS patient_name
          FROM appointments a
          JOIN users u ON u.id = a.patient_id
          ORDER BY a.created_at DESC
        `).all();

  return ok(res, rows);
});

app.post("/api/v1/appointments", requireAuth, requireRole("patient"), (req, res) => {
  const reason = cleanText(req.body?.reason || "", 200);
  const preferredDate = cleanText(req.body?.preferred_date || "", 20);

  if (!reason) return fail(res, "Reason is required.", 400);
  if (!isValidIsoDate(preferredDate)) return fail(res, "Preferred date must be YYYY-MM-DD.", 400);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO appointments (id, patient_id, doctor_id, reason, preferred_date, status, doctor_note, created_at, updated_at)
    VALUES (?, ?, NULL, ?, ?, 'pending', '', ?, ?)
  `).run(id, req.user.id, reason, preferredDate, now, now);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: "CREATE_APPOINTMENT",
    targetType: "appointment",
    targetId: id,
    outcome: "ALLOWED"
  });

  const created = db.prepare(`
    SELECT a.*, u.display_name AS patient_name
    FROM appointments a
    JOIN users u ON u.id = a.patient_id
    WHERE a.id = ?
  `).get(id);

  return ok(res, created, 201);
});

app.patch("/api/v1/appointments/:id/status", requireAuth, requireRole("patient", "doctor"), (req, res) => {
  const id = cleanText(req.params.id, 64);
  const nextStatus = cleanText(req.body?.status || "", 20).toLowerCase();
  const doctorNote = cleanText(req.body?.doctor_note || "", 200);

  const existing = db.prepare("SELECT * FROM appointments WHERE id = ?").get(id);
  if (!existing) return fail(res, "Appointment not found.", 404);

  if (req.user.role === "patient") {
    if (existing.patient_id !== req.user.id) return fail(res, "Forbidden.", 403);
    if (nextStatus !== "cancelled" || existing.status !== "pending") {
      return fail(res, "Patients can only cancel pending appointments.", 409);
    }
  } else {
    if (existing.status !== "pending" || (nextStatus !== "approved" && nextStatus !== "declined")) {
      return fail(res, `Invalid transition from ${existing.status} to ${nextStatus}.`, 409);
    }
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE appointments
    SET status = ?, doctor_id = ?, doctor_note = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextStatus,
    req.user.role === "doctor" ? req.user.id : existing.doctor_id,
    req.user.role === "doctor" ? doctorNote : existing.doctor_note,
    now,
    id
  );

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: `APPOINTMENT_${nextStatus.toUpperCase()}`,
    targetType: "appointment",
    targetId: id,
    outcome: "ALLOWED"
  });

  const updated = db.prepare(`
    SELECT a.*, u.display_name AS patient_name
    FROM appointments a
    JOIN users u ON u.id = a.patient_id
    WHERE a.id = ?
  `).get(id);

  return ok(res, updated);
});

// Medicine orders (doctor-approved, pharmacy-fulfilled)
const FULFILLMENT_TRANSITIONS = {
  approved: new Set(["preparing"]),
  preparing: new Set(["out_for_delivery"]),
  out_for_delivery: new Set(["delivered"]),
  delivered: new Set()
};

app.get("/api/v1/medicine-orders", requireAuth, requireRole("patient", "doctor", "pharmacy"), (req, res) => {
  let rows;
  if (req.user.role === "patient") {
    rows = db.prepare(`
      SELECT m.*, u.display_name AS patient_name
      FROM medicine_orders m
      JOIN users u ON u.id = m.patient_id
      WHERE m.patient_id = ?
      ORDER BY m.created_at DESC
    `).all(req.user.id);
  } else if (req.user.role === "doctor") {
    rows = db.prepare(`
      SELECT m.*, u.display_name AS patient_name
      FROM medicine_orders m
      JOIN users u ON u.id = m.patient_id
      ORDER BY m.created_at DESC
    `).all();
  } else {
    rows = db.prepare(`
      SELECT m.*, u.display_name AS patient_name
      FROM medicine_orders m
      JOIN users u ON u.id = m.patient_id
      WHERE m.status IN ('approved','preparing','out_for_delivery','delivered')
      ORDER BY m.created_at DESC
    `).all();
  }

  return ok(res, rows.map((r) => ({ ...r, requires_doctor_approval: Boolean(r.requires_doctor_approval) })));
});

app.post("/api/v1/medicine-orders", requireAuth, requireRole("patient"), (req, res) => {
  const itemName = cleanText(req.body?.item_name || "", 100);
  const quantity = Number(req.body?.quantity);

  if (!itemName) return fail(res, "Item name is required.", 400);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    return fail(res, "Quantity must be an integer between 1 and 20.", 400);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO medicine_orders (id, patient_id, doctor_id, pharmacy_id, item_name, quantity, requires_doctor_approval, status, doctor_note, created_at, updated_at)
    VALUES (?, ?, NULL, NULL, ?, ?, 1, 'pending_doctor', '', ?, ?)
  `).run(id, req.user.id, itemName, quantity, now, now);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: "CREATE_MEDICINE_ORDER",
    targetType: "medicine_order",
    targetId: id,
    outcome: "ALLOWED"
  });

  const created = db.prepare(`
    SELECT m.*, u.display_name AS patient_name
    FROM medicine_orders m
    JOIN users u ON u.id = m.patient_id
    WHERE m.id = ?
  `).get(id);

  return ok(res, { ...created, requires_doctor_approval: Boolean(created.requires_doctor_approval) }, 201);
});

app.patch("/api/v1/medicine-orders/:id/decision", requireAuth, requireRole("doctor"), (req, res) => {
  const id = cleanText(req.params.id, 64);
  const nextStatus = cleanText(req.body?.status || "", 20).toLowerCase();
  const doctorNote = cleanText(req.body?.doctor_note || "", 200);

  if (nextStatus !== "approved" && nextStatus !== "declined") {
    return fail(res, "Decision must be approved or declined.", 400);
  }

  const existing = db.prepare("SELECT * FROM medicine_orders WHERE id = ?").get(id);
  if (!existing) return fail(res, "Order not found.", 404);
  if (existing.status !== "pending_doctor") {
    return fail(res, `Order is already ${existing.status}.`, 409);
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE medicine_orders
    SET status = ?, doctor_id = ?, doctor_note = ?, updated_at = ?
    WHERE id = ?
  `).run(nextStatus, req.user.id, doctorNote, now, id);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: `ORDER_${nextStatus.toUpperCase()}`,
    targetType: "medicine_order",
    targetId: id,
    outcome: "ALLOWED"
  });

  const updated = db.prepare(`
    SELECT m.*, u.display_name AS patient_name
    FROM medicine_orders m
    JOIN users u ON u.id = m.patient_id
    WHERE m.id = ?
  `).get(id);

  return ok(res, { ...updated, requires_doctor_approval: Boolean(updated.requires_doctor_approval) });
});

app.patch("/api/v1/medicine-orders/:id/fulfillment", requireAuth, requireRole("pharmacy"), (req, res) => {
  const id = cleanText(req.params.id, 64);
  const nextStatus = cleanText(req.body?.status || "", 20).toLowerCase();

  const existing = db.prepare("SELECT * FROM medicine_orders WHERE id = ?").get(id);
  if (!existing) return fail(res, "Order not found.", 404);
  if (!FULFILLMENT_TRANSITIONS[existing.status]?.has(nextStatus)) {
    return fail(res, `Invalid transition from ${existing.status} to ${nextStatus}.`, 409);
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE medicine_orders
    SET status = ?, pharmacy_id = ?, updated_at = ?
    WHERE id = ?
  `).run(nextStatus, req.user.id, now, id);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: `ORDER_${nextStatus.toUpperCase()}`,
    targetType: "medicine_order",
    targetId: id,
    outcome: "ALLOWED"
  });

  const updated = db.prepare(`
    SELECT m.*, u.display_name AS patient_name
    FROM medicine_orders m
    JOIN users u ON u.id = m.patient_id
    WHERE m.id = ?
  `).get(id);

  return ok(res, { ...updated, requires_doctor_approval: Boolean(updated.requires_doctor_approval) });
});

app.patch("/api/v1/medicine-orders/:id/cancel", requireAuth, requireRole("patient"), (req, res) => {
  const id = cleanText(req.params.id, 64);
  const existing = db.prepare("SELECT * FROM medicine_orders WHERE id = ?").get(id);
  if (!existing) return fail(res, "Order not found.", 404);
  if (existing.patient_id !== req.user.id) return fail(res, "Forbidden.", 403);
  if (existing.status !== "pending_doctor") {
    return fail(res, "Only pending orders can be cancelled.", 409);
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE medicine_orders SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, id);

  writeAudit({
    actorId: req.user.id,
    actorRole: req.user.role,
    action: "ORDER_CANCELLED",
    targetType: "medicine_order",
    targetId: id,
    outcome: "ALLOWED"
  });

  const updated = db.prepare("SELECT * FROM medicine_orders WHERE id = ?").get(id);
  return ok(res, { ...updated, requires_doctor_approval: Boolean(updated.requires_doctor_approval) });
});

// Audit logs
app.get("/api/v1/audit-logs", requireAuth, (req, res) => {
  const rows =
    req.user.role === "patient"
      ? db.prepare("SELECT * FROM audit_logs WHERE actor_id = ? ORDER BY created_at DESC LIMIT 50").all(req.user.id)
      : db.prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50").all();
  return ok(res, rows);
});

// Unknown API route handler
app.use("/api", (_req, res) => {
  fail(res, "API endpoint not found.", 404);
});

// Serve frontend static files on the same origin
const frontendDir = path.join(__dirname, "../frontend");
app.use(express.static(frontendDir));

app.get("/", (_req, res) => {
  res.sendFile(path.join(frontendDir, "index.html"));
});

// Global error handler
app.use((err, _req, res, _next) => {
  if (err?.type === "entity.parse.failed") {
    return fail(res, "Invalid JSON payload.", 400);
  }
  console.error("Unhandled server error:", err?.message || err);
  return fail(res, "Internal server error.", 500);
});

setInterval(() => {
  try {
    cleanupExpiredSessions();
  } catch {
    // Ignore transient cleanup failures
  }
}, 60 * 60 * 1000).unref();

const server = app.listen(PORT, HOST, () => {
  const address = server.address();
  const boundPort = address && typeof address === "object" ? address.port : PORT;
  console.log(`Health Ecosystem API + UI listening on http://${HOST}:${boundPort} (${APP_MODE})`);
});