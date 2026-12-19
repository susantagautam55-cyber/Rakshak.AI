const crypto = require("crypto");
const { db } = require("./db");

const VALID_ROLES = new Set(["patient", "doctor", "hospital", "pharmacy"]);
const VALID_BLOOD_GROUPS = new Set(["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SESSION_COOKIE_NAME = "rakshak_session";
const SCRYPT_KEYLEN = 64;

function cleanText(value, maxLen) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

function normalizeEmail(value) {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().slice(0, 120);
}

function isValidEmail(email) {
  return EMAIL_RE.test(email);
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed);
}

function isStrongEnoughPassword(pw) {
  return typeof pw === "string" && pw.length >= 10 && pw.length <= 128;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function hashSessionToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function createSession(userId, ttlHours = 24) {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000);

  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(tokenHash, userId, expiresAt.toISOString(), now.toISOString());

  return { rawToken, expiresAt };
}

function revokeSession(rawToken) {
  if (typeof rawToken !== "string" || !rawToken) return;
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashSessionToken(rawToken));
}

function getUserFromToken(rawToken) {
  if (typeof rawToken !== "string" || rawToken.length < 20) return null;
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(`
      SELECT u.id, u.email, u.role, u.display_name, u.is_simulated, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash);

  if (!row) return null;
  if (row.expires_at <= new Date().toISOString()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    role: row.role,
    display_name: row.display_name,
    is_simulated: Boolean(row.is_simulated)
  };
}

function writeAudit({ actorId = null, actorRole = "anonymous", action, targetType, targetId = null, outcome }) {
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, outcome, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      actorId,
      cleanText(actorRole, 20) || "anonymous",
      cleanText(action, 60) || "UNKNOWN",
      cleanText(targetType, 40) || "unknown",
      targetId ? cleanText(targetId, 64) : null,
      outcome === "DENIED" ? "DENIED" : "ALLOWED",
      new Date().toISOString()
    );
  } catch {
    // Never leak internal DB failures through audit logging
  }
}

function parseBloodGroups(raw) {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  return [...new Set(
    list
      .map((item) => cleanText(String(item), 6).toUpperCase())
      .filter((item) => VALID_BLOOD_GROUPS.has(item))
  )];
}

module.exports = {
  VALID_ROLES,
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
};