import { createHash, randomBytes, randomUUID } from "node:crypto";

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

function validText(value) {
  return typeof value === "string" && value.length > 0;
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
  await client.query(
    `INSERT INTO platform.session_event (
       id, session_id, person_id, event_type, reason, occurred_at,
       replaced_by_session_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [randomUUID(), sessionId, personId, eventType, reason, occurredAt, replacedBySessionId]
  );
}

function publicSession(row, token, idleExpiresAt = row.idle_expires_at) {
  return Object.freeze({
    sessionId: row.id,
    personId: row.person_id,
    issuer: row.issuer,
    subject: row.subject,
    token,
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
      const sessionId = randomUUID();

      return withTransaction(pool, async client => {
        const inserted = await client.query(
          `INSERT INTO platform.app_session (
             id, identity_link_id, person_id, token_hash, created_at,
             last_seen_at, idle_expires_at, absolute_expires_at
           )
           SELECT $1, identity_link.id, identity_link.person_id, $4, $5, $5, $6, $7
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
        const nextId = randomUUID();

        const inserted = await client.query(
          `INSERT INTO platform.app_session (
             id, identity_link_id, person_id, token_hash, created_at,
             last_seen_at, idle_expires_at, absolute_expires_at
           )
           SELECT $1, identity_link.id, identity_link.person_id, $4, $5, $5, $6, $7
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
        }, next.value, idleExpiresAt);
      });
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
