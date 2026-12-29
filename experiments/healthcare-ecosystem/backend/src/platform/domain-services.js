import { createIdentityContextResolver } from "./identity-context.js";
import { createMembershipAuthoriser } from "./membership-authoriser.js";
import { createRouteContextBuilder } from "./route-context-builder.js";
import { createSessionStore } from "./session-store.js";
import { createPatientBloodService } from "../blood/patient-service.js";
import { createBloodCoordinatorService } from "../blood/coordinator-service.js";
import { createHospitalBloodService } from "../blood/hospital-service.js";
import { listInbox } from "../notifications/inbox.js";
import { markNotificationRead } from "../notifications/mark-read.js";

function requirePool(pool, domain) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new Error("INVALID_DOMAIN_DATABASE_POOL:" + domain);
  }
}

export function createHealthcareDomainServices({
  pools, verifySession, sessionPolicy, clock = () => new Date()
}) {
  if (!pools || typeof pools !== "object") throw new Error("DOMAIN_DATABASE_POOLS_REQUIRED");
  const identityPool = pools.identity;
  const organisationPool = pools.organisation;
  const bloodPatientPool = pools.bloodPatient;
  const bloodCoordinatorPool = pools.bloodCoordinator;
  const bloodHospitalPool = pools.bloodHospital;
  const bloodOutboxPool = pools.bloodOutbox;
  const notificationRecipientPool = pools.notificationRecipient;
  const notificationWorkerPool = pools.notificationWorker;
  requirePool(identityPool, "identity");
  requirePool(organisationPool, "organisation");
  requirePool(bloodPatientPool, "blood_patient");
  requirePool(bloodCoordinatorPool, "blood_coordinator");
  requirePool(bloodHospitalPool, "blood_hospital");
  requirePool(bloodOutboxPool, "blood_outbox");
  requirePool(notificationRecipientPool, "notification_recipient");
  requirePool(notificationWorkerPool, "notification_worker");

  const runtimePools = [
    identityPool, organisationPool, bloodPatientPool, bloodCoordinatorPool,
    bloodHospitalPool, bloodOutboxPool, notificationRecipientPool,
    notificationWorkerPool
  ];
  if (new Set(runtimePools).size !== runtimePools.length) {
    throw new Error("DOMAIN_RUNTIME_POOLS_MUST_BE_DISTINCT");
  }
  if (typeof verifySession !== "function") throw new Error("SESSION_VERIFIER_REQUIRED");

  const identityResolver = createIdentityContextResolver({
    identityPool, organisationPool, verifySession, clock
  });
  const membershipAuthoriser = createMembershipAuthoriser(organisationPool, { clock });
  const routeContextBuilder = createRouteContextBuilder(membershipAuthoriser);

  return Object.freeze({
    identityResolver,
    membershipAuthoriser,
    routeContextBuilder,
    sessionStore: sessionPolicy
      ? createSessionStore(identityPool, { ...sessionPolicy, clock })
      : null,
    patientBlood: createPatientBloodService({
      bloodPool: bloodPatientPool, organisationPool
    }),
    coordinatorBlood: createBloodCoordinatorService({
      bloodPool: bloodCoordinatorPool, organisationPool
    }),
    hospitalBlood: createHospitalBloodService({
      bloodPool: bloodHospitalPool, organisationPool
    }),
    notificationInbox: Object.freeze({
      list: (personId, limit) => listInbox(notificationRecipientPool, personId, limit),
      markRead: (attemptId, personId) =>
        markNotificationRead(notificationRecipientPool, attemptId, personId)
    }),
    bloodOutboxPool,
    notificationWorkerPool
  });
}
