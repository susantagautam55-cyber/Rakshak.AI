require("dotenv").config();

const crypto = require("crypto");
const { db } = require("./db");
const { hashPassword } = require("./security");

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || crypto.randomBytes(9).toString("base64url");

const accounts = [
  { id: "user-patient-01", email: "patient@demo.local", role: "patient", name: "Aarav Demo (Fictional)" },
  { id: "user-doctor-01", email: "doctor@demo.local", role: "doctor", name: "Dr. Meera Demo (Fictional)" },
  { id: "user-hospital-01", email: "hospital@demo.local", role: "hospital", name: "Pokhara Demo Hospital (Fictional)" },
  { id: "user-pharmacy-01", email: "pharmacy@demo.local", role: "pharmacy", name: "Lakeview Demo Pharmacy (Fictional)" }
];

const now = new Date().toISOString();

const insertUser = db.prepare(`
  INSERT OR IGNORE INTO users (id, email, password_hash, role, display_name, is_simulated, created_at)
  VALUES (?, ?, ?, ?, ?, 1, ?)
`);

const insertProfile = db.prepare(`
  INSERT OR IGNORE INTO patient_profiles (user_id, blood_group, critical_allergies, emergency_contact, consent_doctor_access, consent_hospital_emergency, updated_at)
  VALUES (?, 'O+', ?, '98000-00000 (Fictional)', 0, 0, ?)
`);

let createdCount = 0;
for (const acc of accounts) {
  const result = insertUser.run(acc.id, acc.email, hashPassword(DEMO_PASSWORD), acc.role, acc.name, now);
  if (result.changes > 0) createdCount += 1;
}

insertProfile.run("user-patient-01", JSON.stringify(["Penicillin (severe)"]), now);

db.prepare(`
  INSERT OR IGNORE INTO ambulance_requests (id, patient_id, hospital_id, pickup_area, note, status, is_simulated, created_at, updated_at)
  VALUES ('amb-001', 'user-patient-01', NULL, 'Lakeside Gate B (Sample)', 'Demo request for workflow testing only.', 'pending', 1, ?, ?)
`).run(now, now);

db.prepare(`
  INSERT OR IGNORE INTO blood_events (id, hospital_id, title, location, event_date, blood_groups_needed, status, created_at)
  VALUES ('blood-001', 'user-hospital-01', 'Community Blood Drive (Sample)', 'Main Hall, Demo Hospital', '2026-12-28', ?, 'open', ?)
`).run(JSON.stringify(["O+", "A+", "B-"]), now);

db.prepare(`
  INSERT OR IGNORE INTO appointments (id, patient_id, doctor_id, reason, preferred_date, status, doctor_note, created_at, updated_at)
  VALUES ('appt-001', 'user-patient-01', NULL, 'Routine follow-up check (demo)', '2026-12-24', 'pending', '', ?, ?)
`).run(now, now);

db.prepare(`
  INSERT OR IGNORE INTO medicine_orders (id, patient_id, doctor_id, pharmacy_id, item_name, quantity, requires_doctor_approval, status, doctor_note, created_at, updated_at)
  VALUES ('med-001', 'user-patient-01', NULL, NULL, 'Cetirizine 10mg (Demo)', 1, 1, 'pending_doctor', '', ?, ?)
`).run(now, now);

db.prepare(`
  INSERT OR IGNORE INTO medicine_orders (id, patient_id, doctor_id, pharmacy_id, item_name, quantity, requires_doctor_approval, status, doctor_note, created_at, updated_at)
  VALUES ('med-002', 'user-patient-01', 'user-doctor-01', NULL, 'ORS Electrolyte Pack (Demo)', 3, 1, 'approved', 'Approved in demo data.', ?, ?)
`).run(now, now);

console.log(`Seed complete. Created ${createdCount} new demo account(s).`);
if (createdCount > 0) {
  console.log("Demo accounts:");
  for (const acc of accounts) console.log(`  - ${acc.role}: ${acc.email}`);
  console.log(`Temporary demo password: ${DEMO_PASSWORD}`);
}