import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { applyMigrations } from "../src/storage/migrations.js";
import { createRequestContextPool } from "../src/storage/request-context-pool.js";
import { submitRequest, recordOrganisationTransition } from "../src/blood/requests.js";
import { createPatientBloodService } from "../src/blood/patient-service.js";
import { createBloodCoordinatorService } from "../src/blood/coordinator-service.js";
import { createHospitalBloodService } from "../src/blood/hospital-service.js";
import { publishPending } from "../src/events/publisher.js";
import { listPublicPosts, getPublicPost } from "../src/content/public-posts.js";
import { createMembershipAuthoriser } from "../src/platform/membership-authoriser.js";
import { createIdentityContextResolver } from "../src/platform/identity-context.js";
import { createSessionStore } from "../src/platform/session-store.js";
import { createRateLimiter } from "../src/platform/rate-limiter.js";
import { createRouteContextBuilder } from "../src/platform/route-context-builder.js";

const adminUrl = process.env.RAKSHAK_TEST_POSTGRES_URL;
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const databaseRoles = new Set([
  "rakshak_identity_resolver",
  "rakshak_session_manager",
  "rakshak_rate_limit_manager",
  "rakshak_patient_blood",
  "rakshak_coordinator_blood",
  "rakshak_hospital_blood_reader",
  "rakshak_public_content_reader",
  "rakshak_outbox_publisher"
]);

function roleBoundPool(pool, role) {
  if (!databaseRoles.has(role)) throw new Error("UNAPPROVED_TEST_ROLE");
  return {
    async connect() {
      const client = await pool.connect();
      try {
        await client.query("SET ROLE " + role);
      } catch (error) {
        client.release(error);
        throw error;
      }
      return {
        query: client.query.bind(client),
        async release(error) {
          try {
            await client.query("RESET ROLE");
          } finally {
            client.release(error);
          }
        }
      };
    },
    async query(statement, values) {
      const client = await this.connect();
      try {
        return await client.query(statement, values);
      } finally {
        await client.release();
      }
    }
  };
}


test("isolated PostgreSQL healthcare workflow", { skip: !adminUrl }, async t => {
  const name = "rakshak_test_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Client({ connectionString: adminUrl });
  let pool;
  let created = false;
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const url = new URL(adminUrl);
    url.pathname = "/" + name;
    pool = new pg.Pool({ connectionString: url.toString() });
    await t.test("migrations apply once", async () => {
      assert.equal((await applyMigrations(pool)).length, 8);
      assert.deepEqual(await applyMigrations(pool), []);
      for (const file of ["001_fictional.sql", "002_public_content.sql"]) {
        await pool.query(await readFile(new URL(`../fixtures/${file}`, import.meta.url), "utf8"));
      }
      await pool.query(await readFile(new URL("../security/001_runtime_roles.sql", import.meta.url), "utf8"));
      await pool.query("INSERT INTO content.public_post (id, kind, title, body, state, published_at) VALUES ($1, 'news', 'Private draft', 'Not public', 'draft', now())", [id(403)]);
    });
    await t.test("runtime roles enforce schema, column and publication boundaries", async () => {
      const roleNames = ["rakshak_rate_limit_manager", "rakshak_rate_limit_owner", "rakshak_session_manager", "rakshak_identity_resolver", "rakshak_identity_lookup_owner", "rakshak_membership_reader", "rakshak_patient_blood", "rakshak_coordinator_blood", "rakshak_hospital_blood_reader", "rakshak_public_content_reader", "rakshak_outbox_publisher", "rakshak_outbox_owner"];
      const roles = await pool.query("SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname = ANY($1::text[])", [roleNames]);
      assert.equal(roles.rows.length, roleNames.length);
      for (const role of roles.rows) {
        assert.equal(role.rolcanlogin, false, role.rolname + " must not accept direct logins");
        assert.equal(role.rolsuper, false, role.rolname + " must not be a superuser");
        assert.equal(role.rolcreatedb, false, role.rolname + " must not create databases");
        assert.equal(role.rolcreaterole, false, role.rolname + " must not create roles");
        assert.equal(role.rolbypassrls, role.rolname === "rakshak_outbox_owner", role.rolname + " has an unexpected row-security bypass setting");
      }
      const privileges = await pool.query(
        "SELECT " +
        "has_column_privilege('rakshak_patient_blood', 'blood.request', 'patient_person_id', 'SELECT') AS patient_reads_own_scope, " +
        "has_column_privilege('rakshak_patient_blood', 'blood.request', 'status', 'UPDATE') AS patient_cannot_update_status, " +
        "has_column_privilege('rakshak_coordinator_blood', 'blood.request', 'status', 'UPDATE') AS coordinator_updates_status, " +
        "has_column_privilege('rakshak_coordinator_blood', 'blood.request', 'patient_person_id', 'SELECT') AS coordinator_cannot_read_patient_id, " +
        "has_column_privilege('rakshak_hospital_blood_reader', 'blood.request', 'patient_person_id', 'SELECT') AS hospital_cannot_read_patient_id, " +
        "has_column_privilege('rakshak_hospital_blood_reader', 'blood.request', 'status', 'UPDATE') AS hospital_cannot_update_status, " +
        "has_table_privilege('rakshak_public_content_reader', 'blood.request', 'SELECT') AS public_cannot_read_blood, " +
        "has_column_privilege('rakshak_identity_resolver', 'platform.identity_link', 'subject', 'SELECT') AS identity_can_directly_read_subject, " +
        "has_column_privilege('rakshak_identity_resolver', 'platform.identity_link', 'status', 'SELECT') AS identity_can_directly_read_link_status, " +
        "has_column_privilege('rakshak_identity_resolver', 'platform.person', 'access_status', 'SELECT') AS identity_can_directly_read_person_access_status, " +
        "has_function_privilege('rakshak_identity_resolver', 'platform.resolve_active_identity(text,text)', 'EXECUTE') AS identity_can_resolve_subject, " +
        "has_column_privilege('rakshak_identity_lookup_owner', 'platform.identity_link', 'subject', 'SELECT') AS identity_lookup_owner_can_read_subject, " +
        "has_column_privilege('rakshak_identity_lookup_owner', 'platform.person', 'access_status', 'SELECT') AS identity_lookup_owner_can_read_person_status, " +
        "has_schema_privilege('rakshak_identity_lookup_owner', 'platform', 'CREATE') AS identity_lookup_owner_can_create_objects, " +
        "has_column_privilege('rakshak_identity_resolver', 'platform.identity_link', 'status', 'UPDATE') AS identity_cannot_change_link_status, " +
        "has_column_privilege('rakshak_identity_resolver', 'platform.person', 'access_status', 'UPDATE') AS identity_cannot_change_person_access_status, " +
        "has_table_privilege('rakshak_identity_resolver', 'blood.request', 'SELECT') AS identity_cannot_read_blood, " +
        "has_table_privilege('rakshak_outbox_publisher', 'outbox.event', 'SELECT') AS publisher_cannot_read_table, " +
        "has_column_privilege('rakshak_outbox_publisher', 'outbox.event', 'published_at', 'UPDATE') AS publisher_cannot_update_directly, " +
        "has_function_privilege('rakshak_outbox_publisher', 'outbox.claim_pending(integer)', 'EXECUTE') AS publisher_can_claim_events, " +
        "has_function_privilege('rakshak_outbox_publisher', 'outbox.mark_published(uuid)', 'EXECUTE') AS publisher_can_mark_published, " +
        "has_column_privilege('rakshak_outbox_publisher', 'outbox.event', 'payload', 'UPDATE') AS publisher_cannot_rewrite_payload, " +
        "has_column_privilege('rakshak_outbox_owner', 'outbox.event', 'published_at', 'UPDATE') AS outbox_owner_can_mark_published, " +
        "has_column_privilege('rakshak_outbox_owner', 'outbox.event', 'payload', 'SELECT') AS outbox_owner_can_read_payload, " +
        "has_schema_privilege('rakshak_outbox_owner', 'outbox', 'CREATE') AS outbox_owner_can_create_objects, " +
        "has_column_privilege('rakshak_session_manager', 'platform.app_session', 'token_hash', 'SELECT') AS session_manager_can_read_sessions, " +
        "has_column_privilege('rakshak_session_manager', 'platform.app_session', 'csrf_token_hash', 'SELECT') AS session_manager_can_read_csrf_hash, " +
        "has_column_privilege('rakshak_session_manager', 'platform.app_session', 'id', 'INSERT') AS session_manager_can_create_sessions, " +
        "has_column_privilege('rakshak_session_manager', 'platform.app_session', 'csrf_token_hash', 'INSERT') AS session_manager_can_create_csrf_hash, " +
        "has_column_privilege('rakshak_session_manager', 'platform.app_session', 'last_seen_at', 'UPDATE') AS session_manager_can_update_sessions, " +
        "has_table_privilege('rakshak_session_manager', 'platform.app_session', 'DELETE') AS session_manager_cannot_delete_sessions, " +
        "has_column_privilege('rakshak_session_manager', 'platform.session_event', 'event_type', 'INSERT') AS session_manager_can_append_events, " +
        "has_column_privilege('rakshak_session_manager', 'platform.session_event', 'id', 'SELECT') AS session_manager_cannot_read_events, " +
        "has_column_privilege('rakshak_session_manager', 'platform.session_event', 'event_type', 'UPDATE') AS session_manager_cannot_update_events, " +
        "has_table_privilege('rakshak_session_manager', 'platform.session_event', 'DELETE') AS session_manager_cannot_delete_events, " +
        "has_table_privilege('rakshak_session_manager', 'blood.request', 'SELECT') AS session_manager_cannot_read_blood, " +
        "has_table_privilege('rakshak_patient_blood', 'platform.app_session', 'SELECT') AS patient_cannot_read_sessions, " +
        "has_function_privilege('rakshak_rate_limit_manager', 'platform.consume_rate_limit_bucket(bytea,integer,integer)', 'EXECUTE') AS rate_manager_can_consume, " +
        "has_table_privilege('rakshak_rate_limit_manager', 'platform.rate_limit_bucket', 'SELECT') AS rate_manager_cannot_read_buckets, " +
        "has_table_privilege('rakshak_rate_limit_manager', 'platform.rate_limit_bucket', 'INSERT') AS rate_manager_cannot_insert_buckets, " +
        "has_table_privilege('rakshak_rate_limit_manager', 'platform.rate_limit_bucket', 'UPDATE') AS rate_manager_cannot_update_buckets, " +
        "has_table_privilege('rakshak_rate_limit_manager', 'platform.rate_limit_bucket', 'DELETE') AS rate_manager_cannot_delete_buckets, " +
        "has_schema_privilege('rakshak_rate_limit_owner', 'platform', 'CREATE') AS rate_owner_cannot_create_objects, " +
        "has_table_privilege('rakshak_rate_limit_owner', 'platform.rate_limit_bucket', 'DELETE') AS rate_owner_can_prune_buckets, " +
        "has_column_privilege('rakshak_rate_limit_owner', 'platform.rate_limit_bucket', 'key_hash', 'SELECT') AS rate_owner_can_read_hash, " +
        "has_column_privilege('rakshak_rate_limit_owner', 'platform.rate_limit_bucket', 'tokens_remaining', 'UPDATE') AS rate_owner_can_update_tokens, " +
        "(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid = 'platform.consume_rate_limit_bucket(bytea,integer,integer)'::regprocedure) AS rate_limit_function_owner"
      );
      const access = privileges.rows[0];
      assert.equal(access.patient_reads_own_scope, true);
      assert.equal(access.patient_cannot_update_status, false);
      assert.equal(access.coordinator_updates_status, true);
      assert.equal(access.coordinator_cannot_read_patient_id, false);
      assert.equal(access.hospital_cannot_read_patient_id, false);
      assert.equal(access.hospital_cannot_update_status, false);
      assert.equal(access.public_cannot_read_blood, false);
      assert.equal(access.identity_can_directly_read_subject, false);
      assert.equal(access.identity_can_directly_read_link_status, false);
      assert.equal(access.identity_can_directly_read_person_access_status, false);
      assert.equal(access.identity_can_resolve_subject, true);
      assert.equal(access.identity_lookup_owner_can_read_subject, true);
      assert.equal(access.identity_lookup_owner_can_read_person_status, true);
      assert.equal(access.identity_lookup_owner_can_create_objects, false);
      assert.equal(access.identity_cannot_change_link_status, false);
      assert.equal(access.identity_cannot_change_person_access_status, false);
      assert.equal(access.identity_cannot_read_blood, false);
      assert.equal(access.publisher_cannot_read_table, false);
      assert.equal(access.publisher_cannot_update_directly, false);
      assert.equal(access.publisher_can_claim_events, true);
      assert.equal(access.publisher_can_mark_published, true);
      assert.equal(access.publisher_cannot_rewrite_payload, false);
      assert.equal(access.outbox_owner_can_mark_published, true);
      assert.equal(access.outbox_owner_can_read_payload, true);
      assert.equal(access.outbox_owner_can_create_objects, false);
      assert.equal(access.session_manager_can_read_sessions, true);
      assert.equal(access.session_manager_can_read_csrf_hash, true);
      assert.equal(access.session_manager_can_create_sessions, true);
      assert.equal(access.session_manager_can_create_csrf_hash, true);
      assert.equal(access.session_manager_can_update_sessions, true);
      assert.equal(access.session_manager_cannot_delete_sessions, false);
      assert.equal(access.session_manager_can_append_events, true);
      assert.equal(access.session_manager_cannot_read_events, false);
      assert.equal(access.session_manager_cannot_update_events, false);
      assert.equal(access.session_manager_cannot_delete_events, false);
      assert.equal(access.session_manager_cannot_read_blood, false);
      assert.equal(access.patient_cannot_read_sessions, false);
      assert.equal(access.rate_manager_can_consume, true);
      assert.equal(access.rate_manager_cannot_read_buckets, false);
      assert.equal(access.rate_manager_cannot_insert_buckets, false);
      assert.equal(access.rate_manager_cannot_update_buckets, false);
      assert.equal(access.rate_manager_cannot_delete_buckets, false);
      assert.equal(access.rate_owner_cannot_create_objects, false);
      assert.equal(access.rate_owner_can_prune_buckets, true);
      assert.equal(access.rate_owner_can_read_hash, true);
      assert.equal(access.rate_owner_can_update_tokens, true);
      assert.equal(access.rate_limit_function_owner, "rakshak_rate_limit_owner");
      const client = await pool.connect();
      try {
        await client.query("SET ROLE rakshak_rate_limit_manager");
        const rateBucket = await client.query(
          "SELECT * FROM platform.consume_rate_limit_bucket(decode(repeat('00', 32), 'hex'), 2, 60000)"
        );
        assert.equal(rateBucket.rows[0].allowed, true);
        assert.equal(Number(rateBucket.rows[0].tokens_remaining), 1);
        await assert.rejects(client.query("SELECT * FROM platform.rate_limit_bucket"), error => error.code === "42501");
        await assert.rejects(
          client.query("INSERT INTO platform.rate_limit_bucket (key_hash, capacity, refill_window_ms, tokens_remaining, last_refill_at, expires_at) VALUES (decode(repeat('01', 32), 'hex'), 2, 60000, 2, now(), now() + interval '1 minute')"),
          error => error.code === "42501"
        );
        await client.query("RESET ROLE");
        await client.query("SET ROLE rakshak_session_manager");
        await assert.rejects(client.query("SELECT * FROM platform.session_event"), error => error.code === "42501");
        await assert.rejects(client.query("SELECT id FROM blood.request"), error => error.code === "42501");
        await client.query("RESET ROLE");
        await client.query("SET ROLE rakshak_public_content_reader");
        const published = await client.query("SELECT id FROM content.public_post ORDER BY id");
        assert.equal(published.rows.length, 2);
        await assert.rejects(client.query("SELECT id FROM blood.request"), error => error.code === "42501");
        await client.query("RESET ROLE");
        await client.query("SET ROLE rakshak_identity_resolver");
        await assert.rejects(
          client.query("SELECT subject FROM platform.identity_link"),
          error => error.code === "42501"
        );
        await assert.rejects(
          client.query("SELECT access_status FROM platform.person"),
          error => error.code === "42501"
        );
        const resolvedIdentity = await client.query(
          "SELECT platform.resolve_active_identity($1, $2) AS person_id",
          ["https://identity.example.test", "patient-subject-001"]
        );
        assert.equal(resolvedIdentity.rows[0].person_id, id(1));
        const unknownIdentity = await client.query(
          "SELECT platform.resolve_active_identity($1, $2) AS person_id",
          ["https://identity.example.test", "unknown-subject"]
        );
        assert.equal(unknownIdentity.rows[0].person_id, null);
        await client.query("RESET ROLE");
        await client.query("SET ROLE rakshak_hospital_blood_reader");
        await assert.rejects(client.query("SELECT patient_person_id FROM blood.request"), error => error.code === "42501");
        await assert.rejects(client.query("UPDATE blood.request SET status = 'closed'"), error => error.code === "42501");
        await client.query("RESET ROLE");
        await client.query("SET ROLE rakshak_coordinator_blood");
        await assert.rejects(client.query("SELECT patient_person_id FROM blood.request"), error => error.code === "42501");
        await client.query("RESET ROLE");
        await client.query("SET ROLE rakshak_outbox_publisher");
        await assert.rejects(
          client.query("SELECT * FROM outbox.event"),
          error => error.code === "42501"
        );
        await assert.rejects(
          client.query("UPDATE outbox.event SET published_at = now()"),
          error => error.code === "42501"
        );
        await client.query("RESET ROLE");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });
    await t.test("application sessions are hashed, bounded, rotated and revocable", { timeout: 90_000 }, async () => {
      let currentTime = new Date("2026-12-29T04:45:00.000Z");
      const sessionPool = roleBoundPool(pool, "rakshak_session_manager");
      const store = createSessionStore(sessionPool, {
        idleTimeoutMs: 60_000,
        absoluteTimeoutMs: 300_000,
        clock: () => new Date(currentTime)
      });

      const created = await store.create({
        issuer: "https://identity.example.test",
        subject: "patient-subject-001"
      });
      assert.equal(created.personId, id(1));
      assert.match(created.token, /^[A-Za-z0-9_-]{43}$/);

      const stored = await pool.query(
        "SELECT token_hash, csrf_token_hash, idle_expires_at, absolute_expires_at FROM platform.app_session WHERE id = $1",
        [created.sessionId]
      );
      assert.equal(stored.rows.length, 1);
      assert.equal(stored.rows[0].token_hash.length, 32);
      assert.notEqual(stored.rows[0].token_hash.toString("base64url"), created.token);
      assert.equal(stored.rows[0].csrf_token_hash.length, 32);
      assert.notEqual(stored.rows[0].csrf_token_hash.toString("base64url"), created.csrfToken);
      assert.match(created.csrfToken, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(await store.verifyCsrf(created.sessionId, created.csrfToken), true);
      assert.equal(await store.verifyCsrf(created.sessionId, Buffer.alloc(32, 1).toString("base64url")), false);

      currentTime = new Date(currentTime.getTime() + 30_000);
      const resolved = await store.resolve(created.token);
      assert.equal(resolved.sessionId, created.sessionId);
      assert.equal(resolved.personId, id(1));
      assert.equal(resolved.issuer, "https://identity.example.test");
      assert.equal(resolved.subject, "patient-subject-001");
      assert.equal(
        resolved.idleExpiresAt,
        new Date(currentTime.getTime() + 60_000).toISOString()
      );
      assert.equal(resolved.expiresAt, created.expiresAt);

      currentTime = new Date(currentTime.getTime() + 15_000);
      const rotated = await store.rotate(created.token);
      assert.ok(rotated);
      assert.notEqual(rotated.token, created.token);
      assert.notEqual(rotated.csrfToken, created.csrfToken);
      assert.equal(rotated.expiresAt, created.expiresAt);
      assert.equal(await store.resolve(created.token), null);
      assert.equal(await store.verifyCsrf(created.sessionId, created.csrfToken), false);
      assert.equal(await store.verifyCsrf(rotated.sessionId, rotated.csrfToken), true);
      assert.equal((await store.resolve(rotated.token)).sessionId, rotated.sessionId);

      assert.equal(await store.revoke(rotated.token), true);
      assert.equal(await store.revoke(rotated.token), false);
      assert.equal(await store.resolve(rotated.token), null);
      assert.equal(await store.verifyCsrf(rotated.sessionId, rotated.csrfToken), false);
      await assert.rejects(
        pool.query(
          "UPDATE platform.app_session SET replaced_by_session_id = $2 WHERE id = $1",
          [rotated.sessionId, created.sessionId]
        ),
        error => error.code === "23514"
      );

      const events = await pool.query(
        "SELECT event_type, reason FROM platform.session_event WHERE person_id = $1",
        [id(1)]
      );
      const recordedEvents = events.rows.map(row => [row.event_type, row.reason]).sort();
      assert.deepEqual(recordedEvents, [
        ["created", "rotation"],
        ["created", "sign_in"],
        ["revoked", "logout"],
        ["rotated", "rotation"]
      ].sort());

      const otherPersonSession = await store.create({
        issuer: "https://identity.example.test",
        subject: "staff-subject-001"
      });
      assert.equal(otherPersonSession.personId, id(2));

      await assert.rejects(
        pool.query(
          "UPDATE platform.app_session SET replaced_by_session_id = $2 WHERE id = $1",
          [created.sessionId, otherPersonSession.sessionId]
        ),
        error => error.code === "23503"
      );
      await assert.rejects(
        pool.query(
          "INSERT INTO platform.session_event (id, session_id, person_id, event_type, reason, occurred_at) VALUES ($1, $2, $3, 'created', 'sign_in', $4)",
          [randomUUID(), created.sessionId, id(2), currentTime]
        ),
        error => error.code === "23503"
      );
      await assert.rejects(
        pool.query(
          "INSERT INTO platform.session_event (id, session_id, person_id, event_type, reason, occurred_at, replaced_by_session_id) VALUES ($1, $2, $3, 'rotated', 'rotation', $4, $5)",
          [randomUUID(), created.sessionId, id(1), currentTime, otherPersonSession.sessionId]
        ),
        error => error.code === "23503"
      );

      await assert.rejects(
        store.create({
          issuer: "https://identity.example.test",
          subject: "not-linked-subject"
        }),
        /IDENTITY_NOT_AVAILABLE/
      );

      const concurrent = await store.create({
        issuer: "https://identity.example.test",
        subject: "patient-subject-001"
      });
      const rotations = await Promise.all([
        store.rotate(concurrent.token),
        store.rotate(concurrent.token)
      ]);
      assert.equal(rotations.filter(Boolean).length, 1);
      const winner = rotations.find(Boolean);
      assert.equal(await store.resolve(concurrent.token), null);
      assert.equal((await store.resolve(winner.token)).sessionId, winner.sessionId);

      const shortLived = await store.create({
        issuer: "https://identity.example.test",
        subject: "patient-subject-001"
      });
      currentTime = new Date(Date.parse(shortLived.expiresAt) + 1);
      assert.equal(await store.resolve(shortLived.token), null);
      assert.equal(await store.rotate(shortLived.token), null);
    });

    await t.test("rate limiter enforces shared buckets without storing raw identifiers", async () => {
      const rateLimitPool = roleBoundPool(pool, "rakshak_rate_limit_manager");
      const limiter = createRateLimiter(rateLimitPool, {
        keySecret: "integration-test-rate-limit-secret-with-32-bytes",
        policies: {
          "auth.login.ip": { limit: 2, windowMs: 86_400_000 },
          "auth.login.account": { limit: 1, windowMs: 86_400_000 }
        }
      });

      const subject = "192.0.2.91";
      const requests = await Promise.all([
        limiter.consume({ operation: "auth.login.ip", subject }),
        limiter.consume({ operation: "auth.login.ip", subject }),
        limiter.consume({ operation: "auth.login.ip", subject }),
        limiter.consume({ operation: "auth.login.ip", subject })
      ]);
      assert.equal(requests.filter(item => item.allowed).length, 2);
      assert.equal(requests.filter(item => !item.allowed).length, 2);
      assert.deepEqual(requests.map(item => item.remaining).sort(), [0, 0, 0, 1]);
      assert.ok(requests.filter(item => !item.allowed).every(item => item.retryAfterSeconds > 0));

      const separateSubject = await limiter.consume({
        operation: "auth.login.ip",
        subject: "192.0.2.92"
      });
      assert.equal(separateSubject.allowed, true);

      const accountBucket = await limiter.consume({
        operation: "auth.login.account",
        subject: "user@example.test"
      });
      assert.equal(accountBucket.allowed, true);

      const keyHash = createHmac("sha256", "integration-test-rate-limit-secret-with-32-bytes")
        .update("auth.login.ip", "utf8")
        .update("\0", "utf8")
        .update(subject, "utf8")
        .digest();
      const stored = await pool.query(
        "SELECT key_hash, capacity, refill_window_ms, tokens_remaining FROM platform.rate_limit_bucket WHERE key_hash = $1",
        [keyHash]
      );
      assert.equal(stored.rows.length, 1);
      assert.equal(stored.rows[0].key_hash.length, 32);
      assert.equal(stored.rows[0].capacity, 2);
      assert.equal(stored.rows[0].refill_window_ms, 86_400_000);
      assert.ok(Number(stored.rows[0].tokens_remaining) < 1);
      assert.notEqual(stored.rows[0].key_hash.toString("utf8"), subject);

      const updatedPolicy = createRateLimiter(rateLimitPool, {
        keySecret: "integration-test-rate-limit-secret-with-32-bytes",
        policies: {
          "auth.login.ip": { limit: 3, windowMs: 86_400_000 }
        }
      });
      const afterPolicyChange = await updatedPolicy.consume({
        operation: "auth.login.ip",
        subject
      });
      assert.equal(afterPolicyChange.allowed, false);
      assert.equal(afterPolicyChange.remaining, 0);

      const columns = await pool.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'platform' AND table_name = 'rate_limit_bucket'"
      );
      assert.deepEqual(columns.rows.map(row => row.column_name).sort(), [
        "capacity", "expires_at", "key_hash", "last_refill_at",
        "refill_window_ms", "tokens_remaining"
      ]);

      const staleHash = Buffer.alloc(32, 77);
      await pool.query(
        "INSERT INTO platform.rate_limit_bucket (key_hash, capacity, refill_window_ms, tokens_remaining, last_refill_at, expires_at) VALUES ($1, 2, 60000, 0, now() - interval '2 days', now() - interval '1 day')",
        [staleHash]
      );
      await limiter.consume({ operation: "auth.login.ip", subject: "192.0.2.93" });
      const stale = await pool.query(
        "SELECT key_hash FROM platform.rate_limit_bucket WHERE key_hash = $1",
        [staleHash]
      );
      assert.equal(stale.rows.length, 0);
    });

    await t.test("verified identity resolves local persons and role-limited workspaces", async () => {
      const identityPool = roleBoundPool(pool, "rakshak_identity_resolver");
      const resolver = createIdentityContextResolver({
        pool: identityPool,
        verifySession: async request => request.session,
        clock: () => new Date("2026-12-29T04:45:00.000Z")
      });
      const patientIdentity = await resolver.resolve({
        session: {
          issuer: "https://identity.example.test",
          subject: "patient-subject-001",
          sessionId: "fictional-session-patient",
          expiresAt: "2027-01-01T00:00:00.000Z"
        }
      });
      assert.equal(patientIdentity.principal.personId, id(1));
      assert.deepEqual(patientIdentity.memberships, []);
      assert.deepEqual(patientIdentity.workspaces.map(item => item.type), ["patient"]);

      const staffIdentity = await resolver.resolve({
        session: {
          issuer: "https://identity.example.test",
          subject: "staff-subject-001",
          sessionId: "fictional-session-staff",
          expiresAt: "2027-01-01T00:00:00.000Z"
        }
      });
      assert.equal(staffIdentity.principal.personId, id(2));
      assert.deepEqual(
        staffIdentity.memberships.map(item => item.id).sort(),
        [id(301), id(302)].sort()
      );
      assert.deepEqual(staffIdentity.workspaces.map(item => item.type), [
        "patient", "blood_coordination", "hospital"
      ]);
      assert.deepEqual(staffIdentity.memberships.find(item => item.id === id(302)).facilities, [
        { id: id(201), name: "Fictional Hospital Facility" }
      ]);

      const authoriser = createMembershipAuthoriser(identityPool, {
        clock: () => new Date("2026-12-29T04:45:00.000Z")
      });
      const contextBuilder = createRouteContextBuilder(authoriser);
      const patientContext = contextBuilder.patient(patientIdentity);
      assert.deepEqual(patientContext, { personId: id(1) });

      const coordinatorContext = await contextBuilder.coordinator(staffIdentity, {
        membershipId: id(301),
        organisationId: id(102)
      });
      assert.equal(coordinatorContext.principal.personId, id(2));
      assert.equal(coordinatorContext.membershipId, id(301));
      assert.equal(coordinatorContext.organisationId, id(102));

      const hospitalContext = await contextBuilder.hospital(staffIdentity, {
        membershipId: id(302),
        facilityId: id(201)
      });
      assert.equal(hospitalContext.principal.personId, id(2));
      assert.equal(hospitalContext.membershipId, id(302));
      assert.equal(hospitalContext.facilityId, id(201));

      await pool.query(
        "UPDATE platform.membership SET status = 'inactive' WHERE id = $1",
        [id(301)]
      );
      await assert.rejects(
        contextBuilder.coordinator(staffIdentity, {
          membershipId: id(301),
          organisationId: id(102)
        }),
        /MEMBERSHIP_NOT_AUTHORIZED/
      );
      await pool.query(
        "UPDATE platform.membership SET status = 'active' WHERE id = $1",
        [id(301)]
      );
    });

    await t.test("suspended people and revoked sign-in links cannot resolve", async () => {
      const identityPool = roleBoundPool(pool, "rakshak_identity_resolver");
      const resolver = createIdentityContextResolver({
        pool: identityPool,
        verifySession: async request => request.session,
        clock: () => new Date("2026-12-29T04:45:00.000Z")
      });
      const patientSession = {
        issuer: "https://identity.example.test",
        subject: "patient-subject-001",
        sessionId: "fictional-session-patient",
        expiresAt: "2027-01-01T00:00:00.000Z"
      };
      const alternateSession = {
        issuer: "https://identity-alt.example.test",
        subject: "patient-subject-alt",
        sessionId: "fictional-session-patient-alt",
        expiresAt: "2027-01-01T00:00:00.000Z"
      };
      await pool.query(
        "INSERT INTO platform.identity_link (id, person_id, issuer, subject) VALUES ($1, $2, $3, $4)",
        [randomUUID(), id(1), alternateSession.issuer, alternateSession.subject]
      );

      await pool.query(
        "UPDATE platform.person SET access_status = 'suspended' WHERE id = $1",
        [id(1)]
      );
      try {
        await assert.rejects(
          resolver.resolve({ session: patientSession }),
          /IDENTITY_NOT_AVAILABLE/
        );
        await assert.rejects(
          resolver.resolve({ session: alternateSession }),
          /IDENTITY_NOT_AVAILABLE/
        );
      } finally {
        await pool.query(
          "UPDATE platform.person SET access_status = 'active' WHERE id = $1",
          [id(1)]
        );
      }

      await pool.query(
        "UPDATE platform.identity_link SET status = 'revoked' WHERE issuer = $1 AND subject = $2",
        [patientSession.issuer, patientSession.subject]
      );
      try {
        await assert.rejects(
          resolver.resolve({ session: patientSession }),
          /IDENTITY_NOT_AVAILABLE/
        );
        const alternateIdentity = await resolver.resolve({ session: alternateSession });
        assert.equal(alternateIdentity.principal.personId, id(1));
      } finally {
        await pool.query(
          "UPDATE platform.identity_link SET status = 'active' WHERE issuer = $1 AND subject = $2",
          [patientSession.issuer, patientSession.subject]
        );
      }
    });

    await t.test("public content list and detail", async () => {
      const news = await listPublicPosts(pool, "news");
      assert.equal(news.length, 1);
      assert.equal((await getPublicPost(pool, "news", id(401))).id, id(401));
      assert.equal(await getPublicPost(pool, "notice", id(401)), null);
    });

    await t.test("organisation and facility membership authorisation", async () => {
      const authoriser = createMembershipAuthoriser(pool, {
        clock: () => new Date("2026-12-29T04:45:00.000Z")
      });

      const coordinator = await authoriser.requireOrganisationMembership({
        personId: id(2),
        membershipId: id(301),
        organisationId: id(102),
        allowedRoles: ["coordinator"]
      });
      assert.equal(coordinator.role, "coordinator");
      assert.equal(coordinator.organisationId, id(102));

      const hospitalStaff = await authoriser.requireFacilityMembership({
        personId: id(2),
        membershipId: id(302),
        facilityId: id(201),
        allowedRoles: ["hospital_staff"]
      });
      assert.equal(hospitalStaff.role, "hospital_staff");
      assert.equal(hospitalStaff.facilityId, id(201));

      await assert.rejects(authoriser.requireOrganisationMembership({
        personId: id(1),
        membershipId: id(301),
        organisationId: id(102),
        allowedRoles: ["coordinator"]
      }), /MEMBERSHIP_NOT_AUTHORIZED/);

      await assert.rejects(authoriser.requireOrganisationMembership({
        personId: id(2),
        membershipId: id(301),
        organisationId: id(101),
        allowedRoles: ["coordinator"]
      }), /MEMBERSHIP_NOT_AUTHORIZED/);

      await assert.rejects(authoriser.requireOrganisationMembership({
        personId: id(2),
        membershipId: id(301),
        organisationId: id(102),
        allowedRoles: ["hospital_staff"]
      }), /MEMBERSHIP_NOT_AUTHORIZED/);

      await assert.rejects(authoriser.requireOrganisationMembership({
        personId: id(2),
        membershipId: id(303),
        organisationId: id(102),
        allowedRoles: ["coordinator"]
      }), /MEMBERSHIP_NOT_AUTHORIZED/);

      await pool.query(
        "UPDATE platform.membership SET status = 'inactive' WHERE id = $1",
        [id(302)]
      );
      await assert.rejects(authoriser.requireFacilityMembership({
        personId: id(2),
        membershipId: id(302),
        facilityId: id(201),
        allowedRoles: ["hospital_staff"]
      }), /MEMBERSHIP_NOT_AUTHORIZED/);
    });

    await t.test("concurrent submission and transition", { timeout: 90_000 }, async () => {
      const input = { submissionKey: "integration-001", hospitalFacilityId: id(201), receivingOrganisationId: id(102) };
      const results = await Promise.all([
        submitRequest(pool, id(1), input),
        submitRequest(pool, id(1), input)
      ]);
      assert.equal(results.filter(x => x.created).length, 1);
      assert.equal(results[0].request.id, results[1].request.id);
      await assert.rejects(submitRequest(pool, id(1), { ...input, receivingOrganisationId: id(101) }), /SUBMISSION_CONFLICT/);
      const requestId = results[0].request.id;
      const actor = { personId: id(2), membershipId: id(301) };
      const change = { nextStatus: "acknowledged", expectedVersion: 1 };
      const outcomes = await Promise.allSettled([
        recordOrganisationTransition(pool, id(102), requestId, actor, change),
        recordOrganisationTransition(pool, id(102), requestId, actor, change)
      ]);
      assert.equal(outcomes.filter(x => x.status === "fulfilled").length, 1);
      assert.match(outcomes.find(x => x.status === "rejected").reason.message, /VERSION_CONFLICT/);
      const history = await pool.query("SELECT count(*)::int AS count FROM blood.transition WHERE request_id = $1", [requestId]);
      const events = await pool.query("SELECT count(*)::int AS count FROM outbox.event WHERE aggregate_id = $1", [requestId]);
      assert.equal(history.rows[0].count, 2);
      assert.equal(events.rows[0].count, 2);
    });
    await t.test("patient directory, history and detail use the current person", async () => {
      const service = createPatientBloodService(pool);
      const directory = await service.directory();
      assert.equal(directory.facilities.some(item => item.id === id(201)), true);
      assert.equal(directory.bloodServices.some(item => item.id === id(102)), true);

      const own = await service.list(id(1));
      assert.equal(own.requests.length, 1);
      const requestId = own.requests[0].id;
      const details = await service.detail(id(1), requestId);
      assert.equal(details.request.id, requestId);
      assert.equal(details.history[0].next_status, "submitted");
      assert.equal(await service.detail(id(2), requestId), null);
    });
    await t.test("inactive directory selections roll back new requests", async () => {
      await pool.query("UPDATE platform.organisation SET status = 'inactive' WHERE id = $1", [id(102)]);
      await assert.rejects(submitRequest(pool, id(1), {
        submissionKey: "inactive-directory-001",
        hospitalFacilityId: id(201),
        receivingOrganisationId: id(102)
      }), /DIRECTORY_SELECTION_UNAVAILABLE/);
      const count = await pool.query(
        "SELECT count(*)::int AS count FROM blood.request WHERE submission_key = $1",
        ["inactive-directory-001"]
      );
      assert.equal(count.rows[0].count, 0);
    });

    await t.test("database roles enforce patient, coordinator and hospital row scopes", { timeout: 90_000 }, async () => {
      await pool.query("UPDATE platform.organisation SET status = 'active' WHERE id = $1", [id(102)]);
      await pool.query("UPDATE platform.membership SET status = 'active' WHERE id = $1", [id(302)]);
      await pool.query(
        "INSERT INTO platform.organisation (id, name, type, status) VALUES ($1, 'Other Fictional Blood Service', 'blood_service', 'active')",
        [id(103)]
      );
      await pool.query(
        "INSERT INTO directory.facility (id, organisation_id, name, status) VALUES ($1, $2, 'Other Fictional Facility', 'active')",
        [id(202), id(101)]
      );

      const sampleRequests = [
        [id(501), id(1), id(201), id(102), "scope-patient-1"],
        [id(502), id(2), id(201), id(102), "scope-patient-2"],
        [id(503), id(1), id(201), id(103), "scope-other-service"],
        [id(504), id(1), id(202), id(102), "scope-other-facility"]
      ];
      for (const row of sampleRequests) {
        await pool.query(
          "INSERT INTO blood.request (id, patient_person_id, hospital_facility_id, receiving_organisation_id, status, version, submission_key) VALUES ($1, $2, $3, $4, 'submitted', 1, $5)",
          row
        );
      }

      const patientPool = roleBoundPool(pool, "rakshak_patient_blood");
      const patientService = createPatientBloodService(patientPool);
      const patientRequests = await patientService.list(id(1));
      const patientRequestIds = patientRequests.requests.map(request => request.id);
      for (const requestId of [id(501), id(503), id(504)]) {
        assert.equal(patientRequestIds.includes(requestId), true);
      }
      assert.equal(patientRequestIds.includes(id(502)), false);
      assert.equal(await patientService.detail(id(1), id(502)), null);

      const submitted = await patientService.submit(id(1), {
        submissionKey: "row-security-submission",
        hospitalFacilityId: id(201),
        receivingOrganisationId: id(102)
      });
      assert.equal(submitted.created, true);
      const patientDetails = await patientService.detail(id(1), submitted.request.id);
      assert.equal(patientDetails.history[0].next_status, "submitted");

      const patientScopedPool = createRequestContextPool(patientPool, { personId: id(1) });
      await assert.rejects(
        patientScopedPool.query(
          "INSERT INTO blood.request (id, patient_person_id, hospital_facility_id, receiving_organisation_id, status, version, submission_key) VALUES ($1, $2, $3, $4, 'closed', 1, $5)",
          [id(505), id(1), id(201), id(102), "invalid-patient-state"]
        ),
        error => error.code === "42501"
      );
      await assert.rejects(
        patientScopedPool.query(
          "INSERT INTO blood.transition (id, request_id, sequence, actor_person_id, next_status) VALUES ($1, $2, 2, $3, 'closed')",
          [id(601), submitted.request.id, id(1)]
        ),
        error => error.code === "42501"
      );

      await assert.rejects(
        patientScopedPool.query(
          "INSERT INTO outbox.event (id, aggregate_id, aggregate_version, event_type, schema_version, payload) VALUES ($1, $2, 1, 'healthcare.blood.request.closed', 1, $3::jsonb)",
          [id(604), id(501), JSON.stringify({ requestId: id(501), status: "closed" })]
        ),
        error => error.code === "42501"
      );

      const coordinatorPool = roleBoundPool(pool, "rakshak_coordinator_blood");
      const coordinatorAuthoriser = createMembershipAuthoriser(coordinatorPool, {
        clock: () => new Date("2026-12-29T04:45:00.000Z")
      });
      const coordinatorMembership = await coordinatorAuthoriser.requireOrganisationMembership({
        personId: id(2),
        membershipId: id(301),
        organisationId: id(102),
        allowedRoles: ["coordinator"]
      });
      const coordinatorService = createBloodCoordinatorService(coordinatorPool);
      const coordinatorScopedPool = createRequestContextPool(coordinatorPool, {
        organisationId: id(102),
        personId: id(2)
      });
      await assert.rejects(
        coordinatorScopedPool.query(
          "INSERT INTO blood.transition (id, request_id, sequence, actor_person_id, actor_membership_id, previous_status, next_status) VALUES ($1, $2, 2, $3, $4, 'submitted', 'acknowledged')",
          [id(602), id(501), id(1), id(301)]
        ),
        error => error.code === "42501"
      );
      await assert.rejects(
        coordinatorScopedPool.query(
          "INSERT INTO blood.transition (id, request_id, sequence, actor_person_id, actor_membership_id, previous_status, next_status) VALUES ($1, $2, 2, $3, $4, 'submitted', 'acknowledged')",
          [id(603), id(501), id(2), id(302)]
        ),
        error => error.code === "42501"
      );

      await assert.rejects(
        coordinatorScopedPool.query(
          "INSERT INTO outbox.event (id, aggregate_id, aggregate_version, event_type, schema_version, payload) VALUES ($1, $2, 1, 'healthcare.blood.request.closed', 1, $3::jsonb)",
          [id(605), id(501), JSON.stringify({ requestId: id(501), status: "closed" })]
        ),
        error => error.code === "42501"
      );
      const coordinatorQueue = await coordinatorService.list(id(102));
      assert.equal(coordinatorQueue.requests.some(request => request.id === id(503)), false);
      assert.equal(coordinatorQueue.requests.some(request => request.id === id(501)), true);
      assert.equal(await coordinatorService.detail(id(102), id(503)), null);

      const changed = await coordinatorService.transition(
        id(102),
        id(501),
        { personId: coordinatorMembership.personId, membershipId: coordinatorMembership.membershipId },
        { nextStatus: "acknowledged", expectedVersion: 1, reason: "Scoped database test" }
      );
      assert.equal(changed.status, "acknowledged");

      const hospitalPool = roleBoundPool(pool, "rakshak_hospital_blood_reader");
      const hospitalAuthoriser = createMembershipAuthoriser(hospitalPool, {
        clock: () => new Date("2026-12-29T04:45:00.000Z")
      });
      const hospitalMembership = await hospitalAuthoriser.requireFacilityMembership({
        personId: id(2),
        membershipId: id(302),
        facilityId: id(201),
        allowedRoles: ["hospital_staff"]
      });
      assert.equal(hospitalMembership.facilityId, id(201));
      const hospitalService = createHospitalBloodService(hospitalPool);
      const hospitalQueue = await hospitalService.list(id(201));
      assert.equal(hospitalQueue.requests.some(request => request.id === id(504)), false);
      assert.equal(hospitalQueue.requests.some(request => request.id === id(503)), true);
      assert.equal(await hospitalService.detail(id(201), id(504)), null);

      const patientAfterTransition = await patientService.detail(id(1), id(501));
      assert.equal(patientAfterTransition.request.status, "acknowledged");
      assert.equal(patientAfterTransition.history.at(-1).next_status, "acknowledged");

      const publisherPool = roleBoundPool(pool, "rakshak_outbox_publisher");
      const publishedAggregates = [];
      const publishedCount = await publishPending(publisherPool, async event => {
        publishedAggregates.push(event.aggregateId);
      }, 100);
      assert.equal(publishedCount > 0, true);
      assert.equal(publishedAggregates.includes(id(501)), true);
      assert.equal(publishedAggregates.includes(submitted.request.id), true);

      const unscoped = await patientPool.connect();
      try {
        const rows = await unscoped.query("SELECT id FROM blood.request");
        assert.equal(rows.rows.length, 0);
      } finally {
        await unscoped.release();
      }
    });

  } finally {
    if (pool) await pool.end();
    try {
      if (created) await admin.query(`DROP DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
  }
});
