const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const dbPath = path.resolve(__dirname, process.env.DB_PATH || "./data/health-ecosystem.sqlite");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");

db.transaction = (fn) => () => {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
};
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('patient','doctor','hospital','pharmacy')),
    display_name TEXT NOT NULL CHECK (length(display_name) <= 80),
    is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0,1)),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

  CREATE TABLE IF NOT EXISTS patient_profiles (
    user_id TEXT PRIMARY KEY,
    blood_group TEXT CHECK (blood_group IS NULL OR blood_group IN ('O+','O-','A+','A-','B+','B-','AB+','AB-')),
    critical_allergies TEXT NOT NULL DEFAULT '[]',
    emergency_contact TEXT NOT NULL DEFAULT '',
    consent_doctor_access INTEGER NOT NULL DEFAULT 0 CHECK (consent_doctor_access IN (0,1)),
    consent_hospital_emergency INTEGER NOT NULL DEFAULT 0 CHECK (consent_hospital_emergency IN (0,1)),
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ambulance_requests (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    hospital_id TEXT,
    pickup_area TEXT NOT NULL CHECK (length(pickup_area) BETWEEN 1 AND 120),
    note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
    status TEXT NOT NULL CHECK (status IN ('pending','dispatched','arrived','completed','cancelled')),
    is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES users(id),
    FOREIGN KEY (hospital_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS blood_events (
    id TEXT PRIMARY KEY,
    hospital_id TEXT NOT NULL,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
    location TEXT NOT NULL CHECK (length(location) BETWEEN 1 AND 120),
    event_date TEXT NOT NULL,
    blood_groups_needed TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('open','closed')),
    created_at TEXT NOT NULL,
    FOREIGN KEY (hospital_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS blood_rsvps (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    patient_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('going','cancelled')),
    created_at TEXT NOT NULL,
    UNIQUE (event_id, patient_id),
    FOREIGN KEY (event_id) REFERENCES blood_events(id) ON DELETE CASCADE,
    FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    doctor_id TEXT,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
    preferred_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending','approved','declined','cancelled')),
    doctor_note TEXT NOT NULL DEFAULT '' CHECK (length(doctor_note) <= 200),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES users(id),
    FOREIGN KEY (doctor_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS medicine_orders (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL,
    doctor_id TEXT,
    pharmacy_id TEXT,
    item_name TEXT NOT NULL CHECK (length(item_name) BETWEEN 1 AND 100),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
    requires_doctor_approval INTEGER NOT NULL DEFAULT 1 CHECK (requires_doctor_approval IN (0,1)),
    status TEXT NOT NULL CHECK (status IN ('pending_doctor','approved','declined','preparing','out_for_delivery','delivered','cancelled')),
    doctor_note TEXT NOT NULL DEFAULT '' CHECK (length(doctor_note) <= 200),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES users(id),
    FOREIGN KEY (doctor_id) REFERENCES users(id),
    FOREIGN KEY (pharmacy_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('ALLOWED','DENIED')),
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
`);

function cleanupExpiredSessions() {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
}

cleanupExpiredSessions();

module.exports = { db, cleanupExpiredSessions };