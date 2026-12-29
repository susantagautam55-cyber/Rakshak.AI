import test from "node:test";
import assert from "node:assert/strict";
import {
  parseSessionCookie,
  createSessionCookie,
  clearSessionCookie,
  createCsrfCookie,
  clearCsrfCookie,
  createCookieSessionVerifier,
  createBrowserRequestGuard
} from "../src/http/session-http-security.js";

const now = new Date("2026-12-29T04:45:00.000Z");
const token = "A".repeat(43);
const csrfToken = "B".repeat(43);
const session = {
  sessionId: "00000000-0000-4000-8000-000000000001",
  token,
  csrfToken,
  expiresAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString()
};

test("session cookie parser returns only the exact host session cookie", () => {
  assert.equal(parseSessionCookie({ headers: {} }), null);
  assert.equal(
    parseSessionCookie({
      headers: { cookie: "theme=dark; __Host-rakshak_session=" + token + "; locale=en" }
    }),
    token
  );
  assert.equal(
    parseSessionCookie({
      headers: { cookie: "__Host-other_session=" + token + "; theme=dark" }
    }),
    null
  );
});

test("session cookie parser rejects duplicate, malformed and oversized cookies", () => {
  assert.throws(
    () => parseSessionCookie({
      headers: { cookie: "__Host-rakshak_session=" + token + "; __Host-rakshak_session=" + token }
    }),
    /INVALID_SESSION_COOKIE/
  );
  assert.throws(
    () => parseSessionCookie({
      headers: { cookie: "__Host-rakshak_session=short" }
    }),
    /INVALID_SESSION_COOKIE/
  );
  assert.throws(
    () => parseSessionCookie({
      headers: { cookie: "x=" + "a".repeat(8200) }
    }),
    /INVALID_SESSION_COOKIE/
  );
  assert.throws(
    () => parseSessionCookie({
      headers: { cookie: ["__Host-rakshak_session=" + token] }
    }),
    /INVALID_REQUEST_HEADER/
  );
});

test("session cookie uses host-only secure HTTP-only attributes and bounded expiry", () => {
  const value = createSessionCookie(session, { now });
  assert.match(value, /^__Host-rakshak_session=[A-Za-z0-9_-]{43}/);
  assert.match(value, /; Path=\//);
  assert.match(value, /; Secure/);
  assert.match(value, /; HttpOnly/);
  assert.match(value, /; SameSite=Lax/);
  assert.match(value, /; Max-Age=3600/);
  assert.match(value, /; Expires=/);
  assert.doesNotMatch(value, /Domain=/i);
  assert.throws(() => createSessionCookie({ ...session, expiresAt: now.toISOString() }, { now }), /SESSION_EXPIRED/);
  assert.throws(() => createSessionCookie({ ...session, token: "invalid" }, { now }), /INVALID_SESSION_TOKEN/);
});

test("CSRF cookie is readable by same-origin code but remains host-only and secure", () => {
  const value = createCsrfCookie(session, { now });
  assert.match(value, /^__Host-rakshak_csrf=[A-Za-z0-9_-]{43}/);
  assert.match(value, /; Path=\//);
  assert.match(value, /; Secure/);
  assert.match(value, /; SameSite=Lax/);
  assert.match(value, /; Max-Age=3600/);
  assert.doesNotMatch(value, /HttpOnly/i);
  assert.doesNotMatch(value, /Domain=/i);
  assert.throws(() => createCsrfCookie({ ...session, csrfToken: "invalid" }, { now }), /INVALID_CSRF_TOKEN/);
});

test("clearing cookies expires both host-only values without changing their scope", () => {
  const sessionCookie = clearSessionCookie();
  const csrfCookie = clearCsrfCookie();
  for (const cookie of [sessionCookie, csrfCookie]) {
    assert.match(cookie, /; Path=\//);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /; SameSite=Lax/);
    assert.match(cookie, /; Max-Age=0/);
    assert.match(cookie, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    assert.doesNotMatch(cookie, /Domain=/i);
  }
  assert.match(sessionCookie, /HttpOnly/);
  assert.doesNotMatch(csrfCookie, /HttpOnly/i);
});

test("cookie session verifier resolves only the opaque cookie through the session store", async () => {
  const calls = [];
  const verifier = createCookieSessionVerifier({
    sessionStore: {
      async resolve(value) {
        calls.push(value);
        return { sessionId: session.sessionId, issuer: "https://identity.example.test", subject: "subject-001", expiresAt: session.expiresAt };
      }
    }
  });

  assert.deepEqual(await verifier({ headers: {} }), null);
  assert.equal(calls.length, 0);

  const resolved = await verifier({
    headers: { cookie: "theme=dark; __Host-rakshak_session=" + token }
  });
  assert.equal(resolved.sessionId, session.sessionId);
  assert.deepEqual(calls, [token]);
});

test("browser request guard allows safe methods without CSRF or origin headers", async () => {
  let checks = 0;
  const guard = createBrowserRequestGuard({
    allowedOrigins: ["https://rakshak.example"],
    sessionStore: { async verifyCsrf() { checks++; return true; } }
  });

  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    assert.equal(await guard.authorize({ method, headers: {} }, null), true);
  }
  assert.equal(checks, 0);
});

test("browser request guard requires exact origin and a valid session-bound CSRF token", async () => {
  const calls = [];
  const guard = createBrowserRequestGuard({
    allowedOrigins: ["https://rakshak.example"],
    sessionStore: {
      async verifyCsrf(sessionId, value) {
        calls.push({ sessionId, value });
        return value === csrfToken;
      }
    }
  });
  const principal = { sessionId: session.sessionId };

  await assert.rejects(
    guard.authorize({ method: "POST", headers: { "x-csrf-token": csrfToken } }, principal),
    /REQUEST_ORIGIN_NOT_ALLOWED/
  );
  await assert.rejects(
    guard.authorize({ method: "POST", headers: { origin: "null", "x-csrf-token": csrfToken } }, principal),
    /REQUEST_ORIGIN_NOT_ALLOWED/
  );
  await assert.rejects(
    guard.authorize({ method: "POST", headers: { origin: "https://rakshak.example.attacker.test", "x-csrf-token": csrfToken } }, principal),
    /REQUEST_ORIGIN_NOT_ALLOWED/
  );
  await assert.rejects(
    guard.authorize({ method: "POST", headers: { origin: "https://rakshak.example" } }, principal),
    /CSRF_VALIDATION_FAILED/
  );
  await assert.rejects(
    guard.authorize({ method: "POST", headers: { origin: "https://rakshak.example", "x-csrf-token": "wrong" } }, principal),
    /CSRF_VALIDATION_FAILED/
  );
  await assert.rejects(
    guard.authorize({ method: "POST", headers: { origin: "https://rakshak.example", "x-csrf-token": csrfToken } }, null),
    /AUTHENTICATION_REQUIRED/
  );
  assert.equal(
    await guard.authorize({
      method: "POST",
      headers: { origin: "https://rakshak.example", "x-csrf-token": csrfToken }
    }, principal),
    true
  );
  assert.deepEqual(calls, [
    { sessionId: session.sessionId, value: "wrong" },
    { sessionId: session.sessionId, value: csrfToken },
    { sessionId: session.sessionId, value: csrfToken }
  ]);
});

test("browser guard validates its exact allowlist and permits explicit localhost development", async () => {
  const store = { async verifyCsrf() { return true; } };
  for (const origins of [[], ["*"], ["https://rakshak.example/path"], ["http://rakshak.example"]]) {
    assert.throws(() => createBrowserRequestGuard({ allowedOrigins: origins, sessionStore: store }));
  }
  assert.throws(() => createBrowserRequestGuard({
    allowedOrigins: ["https://rakshak.example", "https://rakshak.example/"],
    sessionStore: store
  }));

  const local = createBrowserRequestGuard({
    allowedOrigins: ["http://localhost:3000"],
    sessionStore: store,
    allowLocalHttp: true
  });
  assert.equal(await local.authorize({
    method: "DELETE",
    headers: { origin: "http://localhost:3000", "x-csrf-token": csrfToken }
  }, { sessionId: session.sessionId }), true);
  await assert.rejects(
    local.authorize({
      method: "DELETE",
      headers: { origin: "http://127.0.0.1:3000", "x-csrf-token": csrfToken }
    }, { sessionId: session.sessionId }),
    /REQUEST_ORIGIN_NOT_ALLOWED/
  );
});
