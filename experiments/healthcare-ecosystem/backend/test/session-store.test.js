import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createSessionStore } from "../src/platform/session-store.js";

const now = new Date("2026-12-29T04:45:00.000Z");

function poolStub(handler) {
  const calls = [];
  let releases = 0;
  const client = {
    async query(sql, values) {
      calls.push({ sql: sql.trim(), values });
      return handler(sql.trim(), values);
    },
    release() {
      releases++;
    }
  };
  return {
    calls,
    releases: () => releases,
    pool: {
      async query(sql, values) {
        calls.push({ sql: sql.trim(), values });
        return handler(sql.trim(), values);
      },
      async connect() {
        return client;
      }
    }
  };
}

function storeFor(pool, overrides = {}) {
  return createSessionStore(pool, {
    idleTimeoutMs: 30 * 60 * 1000,
    absoluteTimeoutMs: 12 * 60 * 60 * 1000,
    clock: () => now,
    ...overrides
  });
}

test("session creation stores only a hash and records a lifecycle event", async () => {
  const personId = "00000000-0000-4000-8000-000000000001";
  const sessionId = "00000000-0000-4000-8000-000000000099";
  const state = poolStub((sql, values) => {
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
    if (sql.includes("INSERT INTO platform.app_session")) {
      return { rows: [{ id: sessionId, person_id: personId }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO platform.session_event")) return { rows: [], rowCount: 1 };
    if (sql.includes("INSERT INTO audit_outbox.event")) return { rows: [], rowCount: 1 };
    throw new Error("UNEXPECTED_QUERY");
  });
  const store = storeFor(state.pool);
  const created = await store.create({
    issuer: "https://identity.example.test/tenant-a",
    subject: "Subject-001 "
  });

  assert.equal(created.sessionId, sessionId);
  assert.equal(created.personId, personId);
  assert.match(created.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(created.csrfToken, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(created.csrfToken, created.token);
  assert.equal(created.expiresAt, new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString());

  const insert = state.calls.find(call => call.sql.includes("INSERT INTO platform.app_session"));
  const tokenHash = insert.values[3];
  const csrfHash = insert.values[4];
  assert.equal(Buffer.isBuffer(tokenHash), true);
  assert.equal(tokenHash.length, 32);
  assert.notEqual(tokenHash.toString("base64url"), created.token);
  assert.equal(Buffer.isBuffer(csrfHash), true);
  assert.equal(csrfHash.length, 32);
  assert.notEqual(csrfHash.toString("base64url"), created.csrfToken);
  assert.equal(insert.values[1], "https://identity.example.test/tenant-a");
  assert.equal(insert.values[2], "Subject-001 ");

  const event = state.calls.find(call => call.sql.includes("INSERT INTO platform.session_event"));
  assert.equal(event.values[3], "created");
  assert.equal(event.values[4], "sign_in");
  const audit = state.calls.find(call => call.sql.includes("INSERT INTO audit_outbox.event"));
  assert.equal(audit.values[1], "identity.session.created");
  assert.equal(audit.values[3], "person");
  assert.equal(audit.values[5], "app_session");
  assert.equal(audit.values[7], "create");
  assert.equal(state.calls.at(-1).sql, "COMMIT");
  assert.equal(state.releases(), 1);
});

test("invalid identity values and session policy are rejected", async () => {
  const state = poolStub(() => ({ rows: [] }));
  assert.throws(() => storeFor(state.pool, { idleTimeoutMs: 0 }), /INVALID_SESSION_POLICY/);
  assert.throws(() => storeFor(state.pool, { idleTimeoutMs: 5000, absoluteTimeoutMs: 4000 }), /INVALID_SESSION_POLICY/);
  await assert.rejects(
    storeFor(state.pool).create({ issuer: "", subject: "subject" }),
    /INVALID_SESSION_IDENTITY/
  );
  await assert.rejects(
    storeFor(state.pool).create({ issuer: "   ", subject: "subject" }),
    /INVALID_SESSION_IDENTITY/
  );
  await assert.rejects(
    storeFor(state.pool).create({ issuer: "https://identity.example.test", subject: "   " }),
    /INVALID_SESSION_IDENTITY/
  );
});

test("malformed tokens are rejected before reaching the database", async () => {
  const state = poolStub(() => ({ rows: [] }));
  const store = storeFor(state.pool);
  assert.equal(await store.resolve("not-a-session-token"), null);
  assert.equal(await store.rotate("not-a-session-token"), null);
  assert.equal(await store.revoke("not-a-session-token"), false);
  assert.equal(state.calls.length, 0);
});

test("CSRF verification is session-bound and rejects malformed credentials before querying", async () => {
  const csrfToken = "A".repeat(43);
  const digest = createHash("sha256")
    .update(Buffer.from(csrfToken, "base64url"))
    .digest();
  const state = poolStub(sql => {
    if (sql.includes("SELECT session.csrf_token_hash")) {
      return { rows: [{ csrf_token_hash: digest }] };
    }
    throw new Error("UNEXPECTED_QUERY");
  });
  const store = storeFor(state.pool);
  const sessionId = "00000000-0000-4000-8000-000000000099";

  assert.equal(await store.verifyCsrf(sessionId, csrfToken), true);
  assert.equal(await store.verifyCsrf(sessionId, Buffer.alloc(32, 1).toString("base64url")), false);
  assert.equal(await store.verifyCsrf("not-a-session-id", csrfToken), false);
  assert.equal(await store.verifyCsrf(sessionId, "malformed"), false);
  assert.equal(state.calls.length, 2);
  assert.ok(state.calls.every(call => call.sql.includes("identity_link.status = 'active'")));
  assert.ok(state.calls.every(call => call.sql.includes("person.access_status = 'active'")));
});

test("a failed audit write rolls session creation back", async () => {
  const state = poolStub(sql => {
    if (sql === "BEGIN" || sql === "ROLLBACK") return { rows: [] };
    if (sql.includes("INSERT INTO platform.app_session")) {
      return { rows: [{ id: "session-1", person_id: "person-1" }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO platform.session_event")) return { rows: [], rowCount: 1 };
    if (sql.includes("INSERT INTO audit_outbox.event")) throw new Error("AUDIT_WRITE_FAILED");
    throw new Error("UNEXPECTED_QUERY");
  });
  await assert.rejects(
    storeFor(state.pool).create({
      issuer: "https://identity.example.test",
      subject: "subject-001"
    }),
    /AUDIT_WRITE_FAILED/
  );
  assert.equal(state.calls.at(-1).sql, "ROLLBACK");
  assert.equal(state.releases(), 1);
});

test("session resolution refreshes idle expiry but does not change absolute expiry", async () => {
  const personId = "00000000-0000-4000-8000-000000000001";
  const sessionId = "00000000-0000-4000-8000-000000000099";
  const absolute = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  const priorIdle = new Date(now.getTime() + 10 * 60 * 1000);
  const state = poolStub(sql => {
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
    if (sql.startsWith("SELECT") && sql.includes("FOR UPDATE OF session")) {
      return { rows: [{
        id: sessionId,
        person_id: personId,
        idle_expires_at: priorIdle,
        absolute_expires_at: absolute,
        issuer: "https://identity.example.test",
        subject: "subject-001"
      }], rowCount: 1 };
    }
    if (sql.startsWith("UPDATE platform.app_session")) return { rows: [], rowCount: 1 };
    throw new Error("UNEXPECTED_QUERY");
  });
  const store = storeFor(state.pool);
  const resolved = await store.resolve("A".repeat(43));
  assert.equal(resolved.sessionId, sessionId);
  assert.equal(resolved.personId, personId);
  assert.equal(resolved.issuer, "https://identity.example.test");
  assert.equal(resolved.subject, "subject-001");
  assert.equal(resolved.expiresAt, absolute.toISOString());
  assert.equal(resolved.idleExpiresAt, new Date(now.getTime() + 30 * 60 * 1000).toISOString());
});

test("an inactive session identity or an expired session produces no resolution", async () => {
  const state = poolStub(sql => {
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
    if (sql.startsWith("SELECT") && sql.includes("FOR UPDATE OF session")) return { rows: [] };
    throw new Error("UNEXPECTED_QUERY");
  });
  const store = storeFor(state.pool);
  assert.equal(await store.resolve("A".repeat(43)), null);
  assert.ok(state.calls.some(call => call.sql.includes("identity_link.status = 'active'")));
  assert.ok(state.calls.some(call => call.sql.includes("person.access_status = 'active'")));
});
