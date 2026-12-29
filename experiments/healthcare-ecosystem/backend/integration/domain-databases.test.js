import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { applyDomainMigrations } from "../src/storage/domain-migrations.js";
import { createRequestContextPool } from "../src/storage/request-context-pool.js";
import { createIdentityContextResolver } from "../src/platform/identity-context.js";
import { createSessionStore } from "../src/platform/session-store.js";
import { createMembershipAuthoriser } from "../src/platform/membership-authoriser.js";
import { createRouteContextBuilder } from "../src/platform/route-context-builder.js";
import { createPatientBloodService } from "../src/blood/patient-service.js";
import { createBloodCoordinatorService } from "../src/blood/coordinator-service.js";
import { createHospitalBloodService } from "../src/blood/hospital-service.js";
import { storeNotificationPlan } from "../src/notifications/store.js";
import { recordNotificationOutcome } from "../src/notifications/record-outcome.js";
import { listInbox } from "../src/notifications/inbox.js";
import { markNotificationRead } from "../src/notifications/mark-read.js";

const adminUrl = process.env.RAKSHAK_TEST_POSTGRES_URL;
const personId = "00000000-0000-4000-8000-000000000001";
const coordinatorId = "00000000-0000-4000-8000-000000000002";
const otherPersonId = "00000000-0000-4000-8000-000000000003";
const hospitalOrgId = "00000000-0000-4000-8000-000000000101";
const bloodOrgId = "00000000-0000-4000-8000-000000000102";
const facilityId = "00000000-0000-4000-8000-000000000201";
const coordinatorMembershipId = "00000000-0000-4000-8000-000000000301";
const hospitalMembershipId = "00000000-0000-4000-8000-000000000302";

function roleBoundPool(pool, role) {
  const approved = new Set([
    "rakshak_identity_resolver",
    "rakshak_identity_runtime",
    "rakshak_organisation_runtime",
    "rakshak_blood_runtime",
    "rakshak_organisation_membership_reader",
    "rakshak_organisation_directory_reader",
    "rakshak_blood_patient",
    "rakshak_blood_coordinator",
    "rakshak_blood_hospital_reader",
    "rakshak_blood_outbox_publisher",
    "rakshak_identity_app",
    "rakshak_organisation_app",
    "rakshak_blood_patient_app",
    "rakshak_blood_coordinator_app",
    "rakshak_blood_hospital_app",
    "rakshak_blood_outbox_app",
    "rakshak_notification_recipient_app",
    "rakshak_notification_worker_app"
  ]);
  if (!approved.has(role)) throw new Error("UNAPPROVED_TEST_ROLE");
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

function databaseUrl(baseUrl, name) {
  const url = new URL(baseUrl);
  url.pathname = "/" + name;
  return url.toString();
}

test("identity, organisation, blood and notification domains operate from separate databases",
  { skip: !adminUrl }, async t => {
    const domains = ["identity", "organisation", "blood", "notification"];
    const names = domains.map(domain =>
      "rakshak_split_" + domain + "_" + randomUUID().replaceAll("-", "")
    );
    const admin = new pg.Client({ connectionString: adminUrl });
    const pools = {};
    const created = [];

    await admin.connect();
    try {
      for (const name of names) {
        await admin.query('CREATE DATABASE "' + name + '"');
        created.push(name);
      }

      for (let index = 0; index < domains.length; index++) {
        const domain = domains[index];
        pools[domain] = new pg.Pool({
          connectionString: databaseUrl(adminUrl, names[index]),
          max: 4
        });
        const expectedMigrations = domain === "organisation" ? 2 : 3;
        assert.equal((await applyDomainMigrations(pools[domain], domain)).length, expectedMigrations);
        assert.deepEqual(await applyDomainMigrations(pools[domain], domain), []);
      }
      const runtimeLoginSql = await readFile(
        new URL("../security/002_runtime_logins.sql", import.meta.url),
        "utf8"
      );
      await admin.query(runtimeLoginSql);

      const identity = pools.identity;
      const organisation = pools.organisation;
      const blood = pools.blood;
      const notification = pools.notification;

      await identity.query(
        "INSERT INTO platform.person (id) VALUES ($1), ($2), ($3)",
        [personId, coordinatorId, otherPersonId]
      );
      await identity.query(
        "INSERT INTO platform.identity_link (id, person_id, issuer, subject) VALUES " +
        "($1, $2, $3, $4), ($5, $6, $3, $7)",
        [
          "00000000-0000-4000-8000-000000000401",
          personId,
          "https://identity.example.test",
          "patient-001",
          "00000000-0000-4000-8000-000000000402",
          coordinatorId,
          "coordinator-001"
        ]
      );

      await organisation.query(
        "INSERT INTO platform.organisation (id, name, type, status) VALUES " +
        "($1, 'Fictional Hospital', 'hospital', 'active'), " +
        "($2, 'Fictional Blood Service', 'blood_service', 'active')",
        [hospitalOrgId, bloodOrgId]
      );
      await organisation.query(
        "INSERT INTO directory.facility (id, organisation_id, name, status) " +
        "VALUES ($1, $2, 'Fictional Hospital Facility', 'active')",
        [facilityId, hospitalOrgId]
      );
      await organisation.query(
        "INSERT INTO platform.membership " +
        "(id, person_id, organisation_id, role, status, starts_at) VALUES " +
        "($1, $2, $3, 'coordinator', 'active', now() - interval '1 day'), " +
        "($4, $2, $5, 'hospital_staff', 'active', now() - interval '1 day')",
        [coordinatorMembershipId, coordinatorId, bloodOrgId, hospitalMembershipId, hospitalOrgId]
      );

      const identityRuntime = roleBoundPool(identity, "rakshak_identity_app");
      const membershipRuntime = roleBoundPool(
        organisation, "rakshak_organisation_app"
      );
      const identitySessions = createSessionStore(identityRuntime, {
        idleTimeoutMs: 30 * 60 * 1000,
        absoluteTimeoutMs: 12 * 60 * 60 * 1000
      });
      const createdSession = await identitySessions.create({
        issuer: "https://identity.example.test",
        subject: "patient-001"
      });
      const rotatedSession = await identitySessions.rotate(createdSession.token);
      assert.ok(rotatedSession);
      assert.equal(await identitySessions.resolve(createdSession.token), null);
      assert.equal(await identitySessions.revoke(rotatedSession.token), true);
      const identityAudit = await identity.query(
        "SELECT event_type, actor_person_id, resource_type FROM audit_outbox.event ORDER BY event_type"
      );
      assert.deepEqual(identityAudit.rows.map(row => row.event_type), [
        "identity.session.created",
        "identity.session.revoked",
        "identity.session.rotated"
      ]);
      assert.ok(identityAudit.rows.every(row =>
        row.actor_person_id === personId && row.resource_type === "app_session"
      ));
      const rotationCreatedSource = await identity.query(
        "SELECT id, occurred_at FROM platform.session_event " +
        "WHERE session_id = $1 AND event_type = 'created' AND reason = 'rotation'",
        [rotatedSession.sessionId]
      );
      assert.equal(rotationCreatedSource.rows.length, 1);
      await assert.rejects(
        identityRuntime.query(
          `INSERT INTO audit_outbox.event (
            id, event_type, source_event_id, actor_type, actor_person_id,
            resource_type, resource_id, operation, outcome, reason_code,
            occurred_at
          ) VALUES ($1, 'identity.session.created', $2, 'person', $3,
                    'app_session', $4, 'create', 'success', 'sign_in', $5)`,
          [
            randomUUID(),
            rotationCreatedSource.rows[0].id,
            personId,
            rotatedSession.sessionId,
            rotationCreatedSource.rows[0].occurred_at
          ]
        ),
        error => error.code === "42501"
      );
      await assert.rejects(
        identityRuntime.query("SELECT * FROM audit_outbox.event"),
        error => error.code === "42501"
      );

      const identityResolver = createIdentityContextResolver({
        identityPool: identityRuntime,
        organisationPool: membershipRuntime,
        verifySession: async request => request.session
      });

      const patientIdentity = await identityResolver.resolve({
        session: {
          issuer: "https://identity.example.test",
          subject: "patient-001",
          sessionId: "synthetic-patient-session",
          expiresAt: new Date(Date.now() + 60000).toISOString()
        }
      });
      assert.equal(patientIdentity.principal.personId, personId);
      assert.equal(patientIdentity.memberships.length, 0);

      const staffIdentity = await identityResolver.resolve({
        session: {
          issuer: "https://identity.example.test",
          subject: "coordinator-001",
          sessionId: "synthetic-staff-session",
          expiresAt: new Date(Date.now() + 60000).toISOString()
        }
      });
      assert.equal(staffIdentity.principal.personId, coordinatorId);
      assert.equal(staffIdentity.memberships.length, 2);
      assert.equal(staffIdentity.memberships.some(item =>
        item.role === "hospital_staff" &&
        item.facilities.some(facility => facility.id === facilityId)
      ), true);

      const authoriser = createMembershipAuthoriser(membershipRuntime);
      const contexts = createRouteContextBuilder(authoriser);
      const coordinatorContext = await contexts.coordinator(staffIdentity, {
        membershipId: coordinatorMembershipId,
        organisationId: bloodOrgId
      });
      const hospitalContext = await contexts.hospital(staffIdentity, {
        membershipId: hospitalMembershipId,
        facilityId
      });
      assert.equal(coordinatorContext.organisationId, bloodOrgId);
      assert.equal(hospitalContext.facilityId, facilityId);
      await assert.rejects(
        contexts.coordinator(patientIdentity, {
          membershipId: coordinatorMembershipId,
          organisationId: bloodOrgId
        }),
        /MEMBERSHIP_NOT_AUTHORIZED/
      );

      const directoryRuntime = roleBoundPool(
        organisation, "rakshak_organisation_app"
      );
      const patientRuntime = roleBoundPool(blood, "rakshak_blood_patient_app");
      const patientService = createPatientBloodService({
        bloodPool: patientRuntime,
        organisationPool: directoryRuntime
      });
      const directory = await patientService.directory();
      assert.equal(directory.facilities.some(item => item.id === facilityId), true);
      assert.equal(directory.bloodServices.some(item => item.id === bloodOrgId), true);

      const submitted = await patientService.submit(personId, {
        submissionKey: "separate-db-001",
        hospitalFacilityId: facilityId,
        receivingOrganisationId: bloodOrgId
      });
      assert.equal(submitted.created, true);
      const bloodSubmitAudit = await blood.query(
        "SELECT event_type, actor_person_id, resource_id FROM audit_outbox.event " +
        "WHERE event_type = 'blood.request.submitted'"
      );
      assert.equal(bloodSubmitAudit.rows.length, 1);
      assert.equal(bloodSubmitAudit.rows[0].actor_person_id, personId);
      assert.equal(bloodSubmitAudit.rows[0].resource_id, submitted.request.id);
      await assert.rejects(
        patientRuntime.query("SELECT * FROM audit_outbox.event"),
        error => error.code === "42501"
      );

      await blood.query(
        "INSERT INTO blood.request " +
        "(id, patient_person_id, hospital_facility_id, receiving_organisation_id, " +
        "status, version, submission_key) VALUES " +
        "('00000000-0000-4000-8000-000000000501', $1, $2, $3, 'submitted', 1, 'other-person')",
        [otherPersonId, facilityId, bloodOrgId]
      );
      const ownRequests = await patientService.list(personId);
      assert.equal(ownRequests.requests.length, 1);
      assert.equal(ownRequests.requests[0].id, submitted.request.id);

      const coordinatorService = createBloodCoordinatorService({
        bloodPool: roleBoundPool(blood, "rakshak_blood_coordinator_app"),
        organisationPool: directoryRuntime
      });
      const coordinatorQueue = await coordinatorService.list(bloodOrgId);
      assert.equal(coordinatorQueue.requests.length, 2);
      assert.equal(
        coordinatorQueue.requests[0].hospital_facility_name,
        "Fictional Hospital Facility"
      );
      const changed = await coordinatorService.transition(
        bloodOrgId,
        submitted.request.id,
        { personId: coordinatorId, membershipId: coordinatorMembershipId },
        { nextStatus: "acknowledged", expectedVersion: 1 }
      );
      assert.equal(changed.status, "acknowledged");
      const bloodTransitionAudit = await blood.query(
        "SELECT event_type, actor_person_id, resource_id, reason_code " +
        "FROM audit_outbox.event WHERE event_type = 'blood.request.transitioned'"
      );
      assert.equal(bloodTransitionAudit.rows.length, 1);
      assert.equal(bloodTransitionAudit.rows[0].actor_person_id, coordinatorId);
      assert.equal(bloodTransitionAudit.rows[0].resource_id, submitted.request.id);
      assert.equal(bloodTransitionAudit.rows[0].reason_code, "acknowledged");
      const submittedSourceEvent = await blood.query(
        "SELECT id FROM outbox.event " +
        "WHERE aggregate_id = $1 AND event_type = 'healthcare.blood.request.submitted'",
        [submitted.request.id]
      );
      assert.equal(submittedSourceEvent.rows.length, 1);
      const coordinatorAuditContext = createRequestContextPool(
        roleBoundPool(blood, "rakshak_blood_coordinator_app"),
        { personId: coordinatorId, organisationId: bloodOrgId }
      );
      await assert.rejects(
        coordinatorAuditContext.query(
          `INSERT INTO audit_outbox.event (
            id, event_type, source_event_id, actor_type, actor_person_id,
            resource_type, resource_id, operation, outcome, reason_code,
            occurred_at
          ) VALUES ($1, 'blood.request.transitioned', $2, 'person', $3,
                    'blood_request', $4, 'transition', 'success', 'acknowledged',
                    clock_timestamp())`,
          [
            randomUUID(),
            submittedSourceEvent.rows[0].id,
            coordinatorId,
            submitted.request.id
          ]
        ),
        error => error.code === "42501"
      );
      await assert.rejects(
        roleBoundPool(blood, "rakshak_blood_coordinator_app").query(
          "SELECT * FROM audit_outbox.event"
        ),
        error => error.code === "42501"
      );

      const hospitalService = createHospitalBloodService({
        bloodPool: roleBoundPool(blood, "rakshak_blood_hospital_app"),
        organisationPool: directoryRuntime
      });
      const hospitalQueue = await hospitalService.list(facilityId);
      assert.equal(hospitalQueue.requests.length, 2);
      assert.equal(
        hospitalQueue.requests[0].receiving_organisation_name,
        "Fictional Blood Service"
      );
      assert.equal(
        (await patientService.detail(personId, submitted.request.id)).request.status,
        "acknowledged"
      );

      const outboxRuntime = roleBoundPool(blood, "rakshak_blood_outbox_app");
      const pendingEvents = await outboxRuntime.query("SELECT * FROM outbox.claim_pending($1)", [100]);
      assert.equal(pendingEvents.rows.length >= 2, true);
      await assert.rejects(
        outboxRuntime.query("SELECT * FROM outbox.event"),
        error => error.code === "42501"
      );
      const marked = await outboxRuntime.query(
        "SELECT outbox.mark_published($1) AS published",
        [pendingEvents.rows[0].id]
      );
      assert.equal(marked.rows[0].published, true);

      const notificationWorker = roleBoundPool(
        notification, "rakshak_notification_worker_app"
      );
      const notificationRecipient = roleBoundPool(
        notification, "rakshak_notification_recipient_app"
      );
      const event = {
        eventId: randomUUID(),
        eventType: "healthcare.blood.request.submitted",
        schemaVersion: 1,
        aggregateId: submitted.request.id,
        payload: { requestId: submitted.request.id }
      };
      const planned = await storeNotificationPlan(notificationWorker, event, personId);
      assert.equal(planned.created, true);
      assert.ok(planned.id);
      await assert.rejects(
        notificationWorker.query(
          `INSERT INTO audit_outbox.event (
            id, event_type, source_event_id, actor_type, actor_person_id,
            resource_type, resource_id, operation, outcome, reason_code,
            occurred_at
          ) VALUES ($1, 'notification.delivery.outcome', $2, 'service', NULL,
                    'notification_attempt', $2, 'delivery_outcome', 'success',
                    'sent', clock_timestamp())`,
          [randomUUID(), planned.id]
        ),
        error => error.code === "42501"
      );
      assert.equal(
        (await storeNotificationPlan(notificationWorker, event, personId)).created,
        false
      );

      const outcome = await recordNotificationOutcome(
        notificationWorker, planned.id, "sent"
      );
      assert.equal(outcome.attempt.status, "sent");
      assert.equal(outcome.changed, true);
      assert.equal(
        (await recordNotificationOutcome(notificationWorker, planned.id, "sent")).changed,
        false
      );

      const inbox = await listInbox(notificationRecipient, personId);
      assert.equal(inbox.length, 1);
      assert.equal(inbox[0].id, planned.id);
      assert.equal(inbox[0].read_at, null);
      const readReceipt = await markNotificationRead(
        notificationRecipient, planned.id, personId
      );
      assert.equal(readReceipt.created, true);
      assert.ok(readReceipt.readAt);
      assert.equal(
        (await markNotificationRead(notificationRecipient, planned.id, personId)).created,
        false
      );
      assert.ok((await listInbox(notificationRecipient, personId))[0].read_at);
      const notificationAudit = await notification.query(
        "SELECT event_type, actor_type, actor_person_id, resource_id FROM audit_outbox.event"
      );
      assert.equal(notificationAudit.rows.filter(row =>
        row.event_type === "notification.plan.created"
      ).length, 1);
      assert.equal(notificationAudit.rows.filter(row =>
        row.event_type === "notification.delivery.outcome"
      ).length, 1);
      assert.equal(notificationAudit.rows.filter(row =>
        row.event_type === "notification.inbox.viewed"
      ).length, 2);
      const itemReadAudit = notificationAudit.rows.find(row =>
        row.event_type === "notification.inbox.item_read"
      );
      assert.equal(itemReadAudit.actor_person_id, personId);
      const planAudit = notificationAudit.rows.find(row =>
        row.event_type === "notification.plan.created"
      );
      assert.equal(planAudit.actor_type, "service");
      assert.equal(planAudit.actor_person_id, null);
      await assert.rejects(
        notificationRecipient.query("SELECT * FROM audit_outbox.event"),
        error => error.code === "42501"
      );
      await assert.rejects(
        notificationWorker.query("SELECT * FROM audit_outbox.event"),
        error => error.code === "42501"
      );
      assert.deepEqual(await listInbox(notificationRecipient, otherPersonId), []);
      const allInboxViews = await notification.query(
        "SELECT count(*)::int AS count FROM audit_outbox.event " +
        "WHERE event_type = 'notification.inbox.viewed'"
      );
      assert.equal(allInboxViews.rows[0].count, 3);
      await assert.rejects(
        markNotificationRead(notificationRecipient, planned.id, otherPersonId),
        /NOTIFICATION_NOT_FOUND/
      );
      await assert.rejects(
        storeNotificationPlan(notificationRecipient, event, otherPersonId),
        error => error.code === "42501"
      );
      await assert.rejects(
        recordNotificationOutcome(notificationRecipient, planned.id, "failed"),
        /ATTEMPT_NOT_FOUND/
      );
      await assert.rejects(
        notificationWorker.query("SELECT recipient_person_id FROM notification.attempt"),
        error => error.code === "42501"
      );

      assert.equal(
        (await identity.query("SELECT to_regclass('platform.organisation') AS name")).rows[0].name,
        null
      );
      assert.equal(
        (await organisation.query("SELECT to_regclass('platform.identity_link') AS name")).rows[0].name,
        null
      );
      assert.equal(
        (await blood.query("SELECT to_regclass('platform.membership') AS name")).rows[0].name,
        null
      );
      assert.equal(
        (await blood.query("SELECT to_regclass('directory.facility') AS name")).rows[0].name,
        null
      );

      const databaseAccess = await admin.query(
        `SELECT
          has_database_privilege('rakshak_identity_app', $1, 'CONNECT') AS identity_own,
          has_database_privilege('rakshak_identity_app', $2, 'CONNECT') AS identity_org,
          has_database_privilege('rakshak_identity_app', $3, 'CONNECT') AS identity_blood,
          has_database_privilege('rakshak_organisation_app', $1, 'CONNECT') AS org_identity,
          has_database_privilege('rakshak_organisation_app', $2, 'CONNECT') AS org_own,
          has_database_privilege('rakshak_organisation_app', $3, 'CONNECT') AS org_blood,
          has_database_privilege('rakshak_blood_patient_app', $1, 'CONNECT') AS patient_identity,
          has_database_privilege('rakshak_blood_patient_app', $2, 'CONNECT') AS patient_org,
          has_database_privilege('rakshak_blood_patient_app', $3, 'CONNECT') AS patient_own,
          has_database_privilege('rakshak_blood_coordinator_app', $1, 'CONNECT') AS coordinator_identity,
          has_database_privilege('rakshak_blood_coordinator_app', $2, 'CONNECT') AS coordinator_org,
          has_database_privilege('rakshak_blood_coordinator_app', $3, 'CONNECT') AS coordinator_own,
          has_database_privilege('rakshak_blood_hospital_app', $1, 'CONNECT') AS hospital_identity,
          has_database_privilege('rakshak_blood_hospital_app', $2, 'CONNECT') AS hospital_org,
          has_database_privilege('rakshak_blood_hospital_app', $3, 'CONNECT') AS hospital_own,
          has_database_privilege('rakshak_blood_outbox_app', $1, 'CONNECT') AS outbox_identity,
          has_database_privilege('rakshak_blood_outbox_app', $2, 'CONNECT') AS outbox_org,
          has_database_privilege('rakshak_blood_outbox_app', $3, 'CONNECT') AS outbox_own`,
        names.slice(0, 3)
      );
      assert.deepEqual(databaseAccess.rows[0], {
        identity_own: true, identity_org: false, identity_blood: false,
        org_identity: false, org_own: true, org_blood: false,
        patient_identity: false, patient_org: false, patient_own: true,
        coordinator_identity: false, coordinator_org: false, coordinator_own: true,
        hospital_identity: false, hospital_org: false, hospital_own: true,
        outbox_identity: false, outbox_org: false, outbox_own: true
      });
      const notificationAccess = await admin.query(
        `SELECT
          has_database_privilege('rakshak_notification_recipient_app', $1, 'CONNECT') AS recipient_identity,
          has_database_privilege('rakshak_notification_recipient_app', $2, 'CONNECT') AS recipient_organisation,
          has_database_privilege('rakshak_notification_recipient_app', $3, 'CONNECT') AS recipient_blood,
          has_database_privilege('rakshak_notification_recipient_app', $4, 'CONNECT') AS recipient_notification,
          has_database_privilege('rakshak_notification_worker_app', $1, 'CONNECT') AS worker_identity,
          has_database_privilege('rakshak_notification_worker_app', $2, 'CONNECT') AS worker_organisation,
          has_database_privilege('rakshak_notification_worker_app', $3, 'CONNECT') AS worker_blood,
          has_database_privilege('rakshak_notification_worker_app', $4, 'CONNECT') AS worker_notification`,
        names
      );
      assert.deepEqual(notificationAccess.rows[0], {
        recipient_identity: false, recipient_organisation: false,
        recipient_blood: false, recipient_notification: true,
        worker_identity: false, worker_organisation: false,
        worker_blood: false, worker_notification: true
      });

      const loginRoles = await admin.query(
        "SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls " +
        "FROM pg_roles WHERE rolname = ANY($1::text[])",
        [[
          "rakshak_identity_app", "rakshak_organisation_app",
          "rakshak_blood_patient_app", "rakshak_blood_coordinator_app",
          "rakshak_blood_hospital_app", "rakshak_blood_outbox_app",
          "rakshak_notification_recipient_app", "rakshak_notification_worker_app"
        ]]
      );
      assert.equal(loginRoles.rows.length, 8);
      for (const role of loginRoles.rows) {
        assert.equal(role.rolcanlogin, true);
        assert.equal(role.rolsuper, false);
        assert.equal(role.rolcreatedb, false);
        assert.equal(role.rolcreaterole, false);
        assert.equal(role.rolreplication, false);
        assert.equal(role.rolbypassrls, false);
      }

      const unscopedPatientRequests = await patientRuntime.query(
        "SELECT * FROM blood.request"
      );
      assert.deepEqual(unscopedPatientRequests.rows, []);
      await assert.rejects(
        patientRuntime.query("SELECT * FROM outbox.event"),
        error => error.code === "42501"
      );
      await assert.rejects(
        identityRuntime.query("SELECT created_at FROM platform.app_session"),
        error => error.code === "42501"
      );
      await assert.rejects(
        identity.query("SELECT * FROM platform.membership"),
        error => error.code === "42P01"
      );
      await assert.rejects(
        blood.query("SELECT * FROM platform.identity_link"),
        error => error.code === "42P01"
      );
    } finally {
      await Promise.all(Object.values(pools).map(pool => pool.end()));
      for (const name of created.reverse()) {
        const active = await admin.query(
          "SELECT pid FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
          [name]
        );
        assert.equal(active.rows.length, 0, "database still has open connections: " + name);
        await admin.query('DROP DATABASE IF EXISTS "' + name + '"');
      }
      await admin.end();
    }
  });
