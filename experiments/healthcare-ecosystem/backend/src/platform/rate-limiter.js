import { createHmac } from "node:crypto";

const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_SUBJECT_BYTES = 1024;
const MAX_ATTEMPT_LIMIT = 1_000_000;
const OPERATION_PATTERN = /^[a-z][a-z0-9._-]{0,63}$/;

function secretBytes(value) {
  let secret;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    secret = Buffer.from(value);
  } else if (typeof value === "string") {
    secret = Buffer.from(value, "utf8");
  } else {
    throw new Error("RATE_LIMIT_SECRET_REQUIRED");
  }

  if (secret.length < 32) throw new Error("RATE_LIMIT_SECRET_TOO_SHORT");
  return secret;
}

function buildPolicies(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("RATE_LIMIT_POLICIES_REQUIRED");
  }

  const entries = Object.entries(value);
  if (entries.length === 0) throw new Error("RATE_LIMIT_POLICIES_REQUIRED");

  const policies = Object.create(null);
  for (const [operation, policy] of entries) {
    if (!OPERATION_PATTERN.test(operation)) {
      throw new Error("INVALID_RATE_LIMIT_OPERATION");
    }
    if (!policy || typeof policy !== "object" || Array.isArray(policy) ||
        !Number.isSafeInteger(policy.limit) || policy.limit < 1 ||
        policy.limit > MAX_ATTEMPT_LIMIT ||
        !Number.isSafeInteger(policy.windowMs) || policy.windowMs < 1 ||
        policy.windowMs > MAX_WINDOW_MS) {
      throw new Error("INVALID_RATE_LIMIT_POLICY");
    }
    policies[operation] = Object.freeze({
      limit: policy.limit,
      windowMs: policy.windowMs
    });
  }

  return Object.freeze(policies);
}

function validSubject(value) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    Buffer.byteLength(value, "utf8") <= MAX_SUBJECT_BYTES;
}

function makeKeyHash(secret, operation, subject) {
  return createHmac("sha256", secret)
    .update(operation, "utf8")
    .update("\0", "utf8")
    .update(subject, "utf8")
    .digest();
}

function readDate(value, code) {
  const result = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (!Number.isFinite(result.getTime())) throw new Error(code);
  return result;
}

export function createRateLimiter(pool, { keySecret, policies }) {
  if (!pool || typeof pool.query !== "function") {
    throw new Error("INVALID_RATE_LIMIT_DATABASE");
  }

  const secret = secretBytes(keySecret);
  const configuredPolicies = buildPolicies(policies);

  return Object.freeze({
    async consume({ operation, subject }) {
      const policy = configuredPolicies[operation];
      if (!policy) throw new Error("UNKNOWN_RATE_LIMIT_OPERATION");
      if (!validSubject(subject)) throw new Error("INVALID_RATE_LIMIT_SUBJECT");

      const keyHash = makeKeyHash(secret, operation, subject);
      const result = await pool.query(
        "SELECT allowed, tokens_remaining, retry_after_ms, checked_at " +
        "FROM platform.consume_rate_limit_bucket($1, $2, $3)",
        [keyHash, policy.limit, policy.windowMs]
      );

      const row = result.rows?.[0];
      if (!row) throw new Error("RATE_LIMIT_RESULT_MISSING");
      if (typeof row.allowed !== "boolean") {
        throw new Error("INVALID_RATE_LIMIT_RESULT");
      }

      const tokensRemaining = Number(row.tokens_remaining);
      const retryAfterMs = Number(row.retry_after_ms);
      if (!Number.isFinite(tokensRemaining) ||
          tokensRemaining < 0 ||
          tokensRemaining > policy.limit ||
          !Number.isSafeInteger(retryAfterMs) ||
          retryAfterMs < 0) {
        throw new Error("INVALID_RATE_LIMIT_RESULT");
      }

      const checkedAt = readDate(row.checked_at, "INVALID_RATE_LIMIT_TIME_RESULT");
      if ((row.allowed && retryAfterMs !== 0) ||
          (!row.allowed && (tokensRemaining >= 1 || retryAfterMs < 1))) {
        throw new Error("INVALID_RATE_LIMIT_RESULT");
      }

      const retryAt = row.allowed
        ? null
        : new Date(checkedAt.getTime() + retryAfterMs);
      if (retryAt && !Number.isFinite(retryAt.getTime())) {
        throw new Error("INVALID_RATE_LIMIT_RESULT");
      }

      return Object.freeze({
        allowed: row.allowed,
        limit: policy.limit,
        remaining: Math.floor(tokensRemaining),
        retryAfterMs,
        retryAfterSeconds: row.allowed ? 0 : Math.max(1, Math.ceil(retryAfterMs / 1000)),
        retryAt: retryAt?.toISOString() ?? null
      });
    }
  });
}
