import { createIdentityContextResolver } from "./identity-context.js";
import { createMembershipAuthoriser } from "./membership-authoriser.js";
import { createRouteContextBuilder } from "./route-context-builder.js";
import { createSessionStore } from "./session-store.js";
import { createPatientBloodService } from "../blood/patient-service.js";
import { createBloodCoordinatorService } from "../blood/coordinator-service.js";
import { createHospitalBloodService } from "../blood/hospital-service.js";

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
  const bloodPool = pools.blood;
  requirePool(identityPool, "identity");
  requirePool(organisationPool, "organisation");
  requirePool(bloodPool, "blood");

  if (new Set([identityPool, organisationPool, bloodPool]).size !== 3) {
    throw new Error("DOMAIN_DATABASE_POOLS_MUST_BE_DISTINCT");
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
    patientBlood: createPatientBloodService({ bloodPool, organisationPool }),
    coordinatorBlood: createBloodCoordinatorService({ bloodPool, organisationPool }),
    hospitalBlood: createHospitalBloodService({ bloodPool, organisationPool })
  });
}
