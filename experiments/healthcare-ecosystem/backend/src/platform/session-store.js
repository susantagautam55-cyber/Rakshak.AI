import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { appendAuditOutboxEvent } from "../storage/audit-outbox.js";

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const activeSessionQuery = `
  SELECT
    session.id,
    session.identity_link_id,
    session.person_id,
    session.idle_expires_at,
    session.absolute_expires_at,
    identity_link.issuer,
    identity_link.subject
  FROM platform.app_session AS session
  JOIN platform.identity_link AS identity_link
    ON identity_link.id = session.identity_link_id
    AND identity_link.person_id = session.person_id
  JOIN platform.person AS person
    ON person.id = session.person_id
  WHERE session.token_hash = $1
    AND session.revoked_at IS NULL
    AND session.idle_expires_at > $2
    AND session.absolute_expires_at > $2
    AND identity_link.status = 'active'
    AND person.access_status = 'active'
  FOR UPDATE OF session
`;

const activeCsrfSessionQuery = `
  SELECT session.csrf_token_hash
  FROM platform.app_session AS session
  JOIN platform.identity_link AS identity_link
    ON identity_link.id = session.identity_link_id
    AND identity_link.person_id = session.person_id
  JOIN platform.person AS person
    ON person.id = session.person_id
  WHERE session.id = $1
    AND session.revoked_at IS NULL
    AND session.idle_expires_at > $2
    AND session.absolute_expires_at > $2
    AND identity_link.status = 'active'
    AND person.access_status = 'active'
`;

const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function tokenDigest(token) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const bytes = Buffer.from(token, "base64url");
  if (bytes.length !== TOKEN_BYTES || bytes.toString("base64url") !== token) return null;
  return createHash("sha256").update(bytes).digest();
}

function currentTime(clock) {
  const value = clock();
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new Error("INVALID_SESSION_TIME");
  }
  return value;
}

function addMilliseconds(date, milliseconds) {
  const result = new Date(date.getTime() + milliseconds);
  if (!Number.isFinite(result.getTime())) throw new Error("INVALID_SESSION_LIFETIME");
  return result;
}

async function withTransaction(pool, operation) {
  const client = await pool.connect();
  let started = false;
  try {
    await client.query("BEGIN");
    started = true;
    const result = await operation(client);
    await client.query("COMMIT");
    started = false;
    return result;
  } catch (error) {
    if (started) {
      try {
        await client.query("ROLLBACK");
      } catch {
      }
    }
    throw error;
  } finally {
    await client.release();
  }
}

function newToken() {
  const bytes = randomBytes(TOKEN_BYTES);
  return {
    value: bytes.toString("base64url"),
    digest: createHash("sha256").update(bytes).digest()
  };
}

async function insertEvent(client, {
  sessionId,
  personId,
  eventType,
  reason,
  occurredAt,
  replacedBySessionId = null
}) {
  const eventId = randomUUID();
  await client.query(
    `INSERT INTO platform.session_event (
       id, session_id, person_id, event_type, reason, occurred_at,
       replaced_by_session_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [eventId, sessionId, personId, eventType, reason, occurredAt, replacedBySessionId]
  );
  const auditEvent = eventType === "created" && reason === "sign_in"
    ? { eventType: "identity.session.created", operation: "create" }
    : eventType === "rotated"
      ? { eventType: "identity.session.rotated", operation: "rotate" }
      : eventType === "revoked"
        ? { eventType: "identity.session.revoked", operation: "revoke" }
        : null;
  if (auditEvent) {
    await appendAuditOutboxEvent(client, {
      eventType: auditEvent.eventType,
      sourceEventId: eventId,
      actorType: "person",
      actorPersonId: personId,
      resourceType: "app_session",
      resourceId: sessionId,
      operation: auditEvent.operation,
      outcome: "success",
      reasonCode: reason,
      occurredAt
    });
  }
  return eventId;
}

function publicSession(row, token, idleExpiresAt = row.idle_expires_at, csrfToken) {
  return Object.freeze({
    sessionId: row.id,
    personId: row.person_id,
    issuer: row.issuer,
    subject: row.subject,
    token,
    ...(csrfToken ? { csrfToken } : {}),
    idleExpiresAt: new Date(idleExpiresAt).toISOString(),
    expiresAt: new Date(row.absolute_expires_at).toISOString()
  });
}

export function createSessionStore(pool, {
  idleTimeoutMs,
  absoluteTimeoutMs,
  clock = () => new Date()
}) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new Error("INVALID_SESSION_DATABASE_POOL");
  }
  if (!Number.isSafeInteger(idleTimeoutMs) || idleTimeoutMs <= 0 ||
      !Number.isSafeInteger(absoluteTimeoutMs) || absoluteTimeoutMs <= 0 ||
      idleTimeoutMs > absoluteTimeoutMs) {
    throw new Error("INVALID_SESSION_POLICY");
  }
  if (typeof clock !== "function") throw new Error("INVALID_SESSION_CLOCK");

  return Object.freeze({
    async create({ issuer, subject }) {
      if (!validText(issuer) || !validText(subject)) {
        throw new Error("INVALID_SESSION_IDENTITY");
      }

      const now = currentTime(clock);
      const absoluteExpiresAt = addMilliseconds(now, absoluteTimeoutMs);
      const idleExpiresAt = new Date(Math.min(
        addMilliseconds(now, idleTimeoutMs).getTime(),
        absoluteExpiresAt.getTime()
      ));
      const token = newToken();
      const csrfToken = newToken();
      const sessionId = randomUUID();

      return withTransaction(pool, async client => {
        const inserted = await client.query(
          `INSERT INTO platform.app_session (
             id, identity_link_id, person_id, token_hash, csrf_token_hash,
             created_at, last_seen_at, idle_expires_at, absolute_expires_at
           )
           SELECT $1, identity_link.id, identity_link.person_id, $4, $5, $6, $6, $7, $8
           FROM platform.identity_link AS identity_link
           JOIN platform.person AS person
             ON person.id = identity_link.person_id
           WHERE identity_link.issuer = $2
             AND identity_link.subject = $3
             AND identity_link.status = 'active'
             AND person.access_status = 'active'
           RETURNING id, person_id`,
          [
            sessionId,
            issuer,
            subject,
            token.digest,
            csrfToken.digest,
            now,
            idleExpiresAt,
            absoluteExpiresAt
          ]
        );
        const row = inserted.rows?.[0];
        if (!row) throw new Error("IDENTITY_NOT_AVAILABLE");

        await insertEvent(client, {
          sessionId: row.id,
          personId: row.person_id,
          eventType: "created",
          reason: "sign_in",
          occurredAt: now
        });

        return Object.freeze({
          sessionId: row.id,
          personId: row.person_id,
          token: token.value,
          csrfToken: csrfToken.value,
          idleExpiresAt: idleExpiresAt.toISOString(),
          expiresAt: absoluteExpiresAt.toISOString()
        });
      });
    },

    async resolve(tokenValue) {
      const digest = tokenDigest(tokenValue);
      if (!digest) return null;
      const now = currentTime(clock);

      return withTransaction(pool, async client => {
        const selected = await client.query(activeSessionQuery, [digest, now]);
        const row = selected.rows?.[0];
        if (!row) return null;

        const absoluteTime = new Date(row.absolute_expires_at).getTime();
        const currentIdleTime = new Date(row.idle_expires_at).getTime();
        const requestedIdleTime = addMilliseconds(now, idleTimeoutMs).getTime();
        const nextIdleExpiresAt = new Date(Math.min(
          Math.max(currentIdleTime, requestedIdleTime),
          absoluteTime
        ));

        const updated = await client.query(
          `UPDATE platform.app_session
           SET last_seen_at = GREATEST(last_seen_at, $2),
               idle_expires_at = $3
           WHERE id = $1
             AND revoked_at IS NULL`,
          [row.id, now, nextIdleExpiresAt]
        );
        if (updated.rowCount !== 1) return null;

        return publicSession(row, undefined, nextIdleExpiresAt);
      });
    },

    async rotate(tokenValue) {
      const digest = tokenDigest(tokenValue);
      if (!digest) return null;
      const now = currentTime(clock);

      return withTransaction(pool, async client => {
        const selected = await client.query(activeSessionQuery, [digest, now]);
        const previous = selected.rows?.[0];
        if (!previous) return null;

        const absoluteExpiresAt = new Date(previous.absolute_expires_at);
        const idleExpiresAt = new Date(Math.min(
          addMilliseconds(now, idleTimeoutMs).getTime(),
          absoluteExpiresAt.getTime()
        ));
        const next = newToken();
        const nextCsrfToken = newToken();
        const nextId = randomUUID();

        const inserted = await client.query(
          `INSERT INTO platform.app_session (
             id, identity_link_id, person_id, token_hash, csrf_token_hash,
             created_at, last_seen_at, idle_expires_at, absolute_expires_at
           )
           SELECT $1, identity_link.id, identity_link.person_id, $4, $5, $6, $6, $7, $8
           FROM platform.identity_link AS identity_link
           JOIN platform.person AS person
             ON person.id = identity_link.person_id
           WHERE identity_link.id = $2
             AND identity_link.person_id = $3
             AND identity_link.status = 'active'
             AND person.access_status = 'active'
           RETURNING id, person_id`,
          [
            nextId,
            previous.identity_link_id,
            previous.person_id,
            next.digest,
            nextCsrfToken.digest,
            now,
            idleExpiresAt,
            absoluteExpiresAt
          ]
        );
        const row = inserted.rows?.[0];
        if (!row) throw new Error("IDENTITY_NOT_AVAILABLE");

        const revoked = await client.query(
          `UPDATE platform.app_session
           SET revoked_at = $2,
               revocation_reason = 'rotated',
               replaced_by_session_id = $3
           WHERE id = $1
             AND revoked_at IS NULL`,
          [previous.id, now, nextId]
        );
        if (revoked.rowCount !== 1) throw new Error("SESSION_ROTATION_CONFLICT");

        await insertEvent(client, {
          sessionId: previous.id,
          personId: previous.person_id,
          eventType: "rotated",
          reason: "rotation",
          occurredAt: now,
          replacedBySessionId: row.id
        });
        await insertEvent(client, {
          sessionId: row.id,
          personId: row.person_id,
          eventType: "created",
          reason: "rotation",
          occurredAt: now
        });

        return publicSession({
          id: row.id,
          person_id: row.person_id,
          issuer: previous.issuer,
          subject: previous.subject,
          absolute_expires_at: absoluteExpiresAt
        }, next.value, idleExpiresAt, nextCsrfToken.value);
      });
    },

    async verifyCsrf(sessionId, csrfTokenValue) {
      if (typeof sessionId !== "string" || !SESSION_ID_PATTERN.test(sessionId)) return false;
      const candidateDigest = tokenDigest(csrfTokenValue);
      if (!candidateDigest) return false;
      const now = currentTime(clock);
      const result = await pool.query(activeCsrfSessionQuery, [sessionId, now]);
      const storedDigest = result.rows?.[0]?.csrf_token_hash;
      if (!Buffer.isBuffer(storedDigest) || storedDigest.length !== TOKEN_BYTES) return false;
      return timingSafeEqual(storedDigest, candidateDigest);
    },

    async revoke(tokenValue) {
      const digest = tokenDigest(tokenValue);
      if (!digest) return false;
      const now = currentTime(clock);

      return withTransaction(pool, async client => {
        const selected = await client.query(
          `SELECT id, person_id
           FROM platform.app_session
           WHERE token_hash = $1
             AND revoked_at IS NULL
           FOR UPDATE`,
          [digest]
        );
        const row = selected.rows?.[0];
        if (!row) return false;

        const updated = await client.query(
          `UPDATE platform.app_session
           SET revoked_at = $2,
               revocation_reason = 'logout'
           WHERE id = $1
             AND revoked_at IS NULL`,
          [row.id, now]
        );
        if (updated.rowCount !== 1) return false;

        await insertEvent(client, {
          sessionId: row.id,
          personId: row.person_id,
          eventType: "revoked",
          reason: "logout",
          occurredAt: now
        });
        return true;
      });
    }
  });
}
