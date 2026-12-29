import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRateLimiter } from "../src/platform/rate-limiter.js";

const secret = "a-secure-test-secret-with-at-least-32-bytes";
const now = new Date("2026-12-29T04:45:00.000Z");
const windowEnd = new Date(now.getTime() + 60_000);

function poolStub(handler) {
  const calls = [];
  return {
    calls,
    pool: {
      async query(sql, values) {
        calls.push({ sql, values });
        return handler(sql, values);
      }
    }
  };
}

function limiterFor(pool, overrides = {}) {
  return createRateLimiter(pool, {
    keySecret: secret,
    policies: {
      "auth.login.ip": { limit: 4, windowMs: 60_000 },
      "auth.login.account": { limit: 3, windowMs: 60_000 },
      "auth.callback": { limit: 8, windowMs: 5 * 60_000 }
    },
    ...overrides
  });
}

function expectedHash(operation, subject) {
  return createHmac("sha256", secret)
    .update(operation, "utf8")
    .update("\0", "utf8")
    .update(subject, "utf8")
    .digest();
}

test("rate limit consumption sends a keyed hash and uses the configured operation policy", async () => {
  const state = poolStub((sql, values) => ({
    rows: [{
      attempt_count: 2,
      window_started_at: now,
      window_ends_at: windowEnd,
      checked_at: now
    }]
  }));
  const limiter = limiterFor(state.pool);
  const result = await limiter.consume({
    operation: "auth.login.ip",
    subject: "192.0.2.10"
  });

  assert.deepEqual(result, {
    allowed: true,
    limit: 4,
    remaining: 2,
    retryAfterSeconds: 0,
    resetAt: windowEnd.toISOString()
  });
  assert.equal(state.calls.length, 1);
  assert.equal(
    state.calls[0].sql,
    "SELECT attempt_count, window_started_at, window_ends_at, checked_at " +
    "FROM platform.consume_rate_limit_bucket($1, $2)"
  );
  assert.deepEqual(state.calls[0].values, [
    expectedHash("auth.login.ip", "192.0.2.10"),
    60_000
  ]);
  assert.equal(state.calls[0].values.some(value => value === "192.0.2.10"), false);
});

test("the configured threshold denies excess attempts and calculates a retry delay", async () => {
  const checkedAt = new Date(now.getTime() + 12_345);
  const state = poolStub(() => ({
    rows: [{
      attempt_count: 5,
      window_started_at: now,
      window_ends_at: windowEnd,
      checked_at: checkedAt
    }]
  }));
  const result = await limiterFor(state.pool).consume({
    operation: "auth.login.ip",
    subject: "198.51.100.8"
  });

  assert.deepEqual(result, {
    allowed: false,
    limit: 4,
    remaining: 0,
    retryAfterSeconds: 48,
    resetAt: windowEnd.toISOString()
  });
});

test("attempts are isolated by operation and subject without storing either raw value", async () => {
  const state = poolStub(() => ({
    rows: [{
      attempt_count: 1,
      window_started_at: now,
      window_ends_at: windowEnd,
      checked_at: now
    }]
  }));
  const limiter = limiterFor(state.pool);
  await limiter.consume({ operation: "auth.login.ip", subject: "192.0.2.10" });
  await limiter.consume({ operation: "auth.login.account", subject: "192.0.2.10" });
  await limiter.consume({ operation: "auth.login.ip", subject: "192.0.2.11" });

  assert.notDeepEqual(state.calls[0].values[0], state.calls[1].values[0]);
  assert.notDeepEqual(state.calls[0].values[0], state.calls[2].values[0]);
  assert.deepEqual(state.calls[0].values[0], expectedHash("auth.login.ip", "192.0.2.10"));
  assert.equal(state.calls.every(call => call.values.every(value => typeof value !== "string")), true);
});

test("invalid operations and subjects are rejected before reaching PostgreSQL", async () => {
  const state = poolStub(() => ({ rows: [] }));
  const limiter = limiterFor(state.pool);
  await assert.rejects(
    limiter.consume({ operation: "auth.password", subject: "account" }),
    /UNKNOWN_RATE_LIMIT_OPERATION/
  );
  await assert.rejects(
    limiter.consume({ operation: "auth.login.ip", subject: "" }),
    /INVALID_RATE_LIMIT_SUBJECT/
  );
  await assert.rejects(
    limiter.consume({ operation: "auth.login.ip", subject: "   " }),
    /INVALID_RATE_LIMIT_SUBJECT/
  );
  await assert.rejects(
    limiter.consume({ operation: "auth.login.ip", subject: "x".repeat(1025) }),
    /INVALID_RATE_LIMIT_SUBJECT/
  );
  assert.equal(state.calls.length, 0);
});

test("database, secret and policy configuration must be explicit and bounded", () => {
  const state = poolStub(() => ({ rows: [] }));
  assert.throws(
    () => createRateLimiter(null, { keySecret: secret, policies: { login: { limit: 1, windowMs: 1000 } } }),
    /INVALID_RATE_LIMIT_DATABASE/
  );
  assert.throws(
    () => createRateLimiter(state.pool, { policies: { login: { limit: 1, windowMs: 1000 } } }),
    /RATE_LIMIT_SECRET_REQUIRED/
  );
  assert.throws(
    () => createRateLimiter(state.pool, { keySecret: "short", policies: { login: { limit: 1, windowMs: 1000 } } }),
    /RATE_LIMIT_SECRET_TOO_SHORT/
  );
  assert.throws(
    () => createRateLimiter(state.pool, { keySecret: secret, policies: {} }),
    /RATE_LIMIT_POLICIES_REQUIRED/
  );
  assert.throws(
    () => createRateLimiter(state.pool, { keySecret: secret, policies: { "Invalid Operation": { limit: 1, windowMs: 1000 } } }),
    /INVALID_RATE_LIMIT_OPERATION/
  );
  for (const policy of [
    { limit: 0, windowMs: 1000 },
    { limit: 1.5, windowMs: 1000 },
    { limit: 1, windowMs: 0 },
    { limit: 1, windowMs: 86_400_001 }
  ]) {
    assert.throws(
      () => createRateLimiter(state.pool, { keySecret: secret, policies: { login: policy } }),
      /INVALID_RATE_LIMIT_POLICY/
    );
  }
});

test("malformed database results fail closed instead of allowing the request", async () => {
  const state = poolStub(() => ({ rows: [] }));
  const limiter = limiterFor(state.pool);
  await assert.rejects(
    limiter.consume({ operation: "auth.login.ip", subject: "192.0.2.10" }),
    /RATE_LIMIT_RESULT_MISSING/
  );

  const invalid = poolStub(() => ({
    rows: [{
      attempt_count: -1,
      window_started_at: now,
      window_ends_at: windowEnd,
      checked_at: now
    }]
  }));
  await assert.rejects(
    limiterFor(invalid.pool).consume({ operation: "auth.login.ip", subject: "192.0.2.10" }),
    /INVALID_RATE_LIMIT_RESULT/
  );

  const badWindow = poolStub(() => ({
    rows: [{
      attempt_count: 1,
      window_started_at: windowEnd,
      window_ends_at: now,
      checked_at: now
    }]
  }));
  await assert.rejects(
    limiterFor(badWindow.pool).consume({ operation: "auth.login.ip", subject: "192.0.2.10" }),
    /INVALID_RATE_LIMIT_WINDOW_RESULT/
  );
});

test("database failures propagate so callers can fail closed", async () => {
  const state = poolStub(() => {
    throw new Error("RATE_LIMIT_DATABASE_UNAVAILABLE");
  });
  await assert.rejects(
    limiterFor(state.pool).consume({ operation: "auth.login.ip", subject: "192.0.2.10" }),
    /RATE_LIMIT_DATABASE_UNAVAILABLE/
  );
});
