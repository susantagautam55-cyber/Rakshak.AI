import test from "node:test";
import assert from "node:assert/strict";
import {
  createIdentityContextResolver,
  isVerifiedPrincipal
} from "../src/platform/identity-context.js";
import { createRouteContextBuilder } from "../src/platform/route-context-builder.js";
import { createAuthenticatedBloodRoutes } from "../src/http/authenticated-blood-routes.js";

const now = new Date("2026-12-29T04:45:00.000Z");
const session = {
  issuer: "https://identity.example.test",
  subject: "person-subject-001",
  sessionId: "session-001",
  expiresAt: "2027-01-01T00:00:00.000Z"
};
const membershipRows = [
  {
    id: "membership-blood",
    organisation_id: "blood-service-001",
    organisation_name: "Fictional Blood Service",
    organisation_type: "blood_service",
    role: "coordinator",
    starts_at: "2026-01-01T00:00:00.000Z",
    ends_at: null,
    facilities: []
  },
  {
    id: "membership-hospital",
    organisation_id: "hospital-001",
    organisation_name: "Fictional Hospital",
    organisation_type: "hospital",
    role: "hospital_staff",
    starts_at: "2026-01-01T00:00:00.000Z",
    ends_at: null,
    facilities: [{ id: "facility-001", name: "Fictional Hospital Facility" }]
  }
];

function poolStub({ personId = "person-001", memberships = membershipRows } = {}) {
  const calls = [];
  const pool = {
    calls,
    async query(sql, values) {
      calls.push({ sql, values, connection: "pool" });
      if (sql.includes("platform.resolve_active_identity")) {
        return { rows: personId ? [{ person_id: personId }] : [] };
      }
      throw new Error("UNEXPECTED_POOL_QUERY");
    },
    async connect() {
      return {
        async query(sql, values) {
          calls.push({ sql, values, connection: "client" });
          if (sql.includes("FROM platform.membership AS membership")) {
            return { rows: memberships };
          }
          return { rows: [] };
        },
        release() {
          calls.push({ sql: "RELEASE", connection: "client" });
        }
      };
    }
  };
  return pool;
}

function resolverFor(pool, overrides = {}) {
  return createIdentityContextResolver({
    pool,
    verifySession: async () => session,
    clock: () => now,
    ...overrides
  });
}

test("verified identity resolves to a local person and only that person's current memberships", async () => {
  const pool = poolStub();
  const resolver = resolverFor(pool);
  const result = await resolver.resolve({ headers: { cookie: "session=opaque-value" } });

  assert.equal(result.principal.personId, "person-001");
  assert.equal(result.principal.issuer, session.issuer);
  assert.equal(result.principal.subject, session.subject);
  assert.equal(isVerifiedPrincipal(result.principal), true);
  assert.deepEqual(result.memberships.map(item => item.id), [
    "membership-blood",
    "membership-hospital"
  ]);
  assert.deepEqual(result.workspaces.map(item => item.type), [
    "patient",
    "blood_coordination",
    "hospital"
  ]);

  const identityQuery = pool.calls.find(call => call.sql.includes("platform.resolve_active_identity"));
  assert.deepEqual(identityQuery.values, [session.issuer, session.subject]);
  assert.match(identityQuery.sql, /platform\.resolve_active_identity\(\$1, \$2\)/);
  const membershipQuery = pool.calls.find(call => call.sql.includes("FROM platform.membership AS membership"));
  assert.deepEqual(membershipQuery.values, ["person-001", now.toISOString()]);
  assert.match(membershipQuery.sql, /membership\.status = 'active'/);
  assert.match(membershipQuery.sql, /organisation\.status = 'active'/);
  assert.match(membershipQuery.sql, /membership\.ends_at > \$2::timestamptz/);
  assert.ok(pool.calls.some(call =>
    call.sql.includes("set_config($1, $2, true)") &&
    call.values?.[0] === "rakshak.person_id" &&
    call.values?.[1] === "person-001"
  ));
});

test("identity resolution preserves exact issuer, subject and session identifiers", async () => {
  const exactSession = {
    ...session,
    issuer: "https://identity.example.test/tenant-a",
    subject: "Person-Subject-001 ",
    sessionId: "session-001 "
  };
  const pool = poolStub();
  const result = await resolverFor(pool, {
    verifySession: async () => exactSession
  }).resolve({});

  const identityQuery = pool.calls.find(call =>
    call.sql.includes("platform.resolve_active_identity")
  );
  assert.deepEqual(identityQuery.values, [
    exactSession.issuer,
    exactSession.subject
  ]);
  assert.equal(result.principal.issuer, exactSession.issuer);
  assert.equal(result.principal.subject, exactSession.subject);
  assert.equal(result.principal.sessionId, exactSession.sessionId);
});

test("a patient without staff memberships receives only the patient workspace", async () => {
  const pool = poolStub({ memberships: [] });
  const result = await resolverFor(pool).resolve({});
  assert.deepEqual(result.memberships, []);
  assert.deepEqual(result.workspaces, [
    { type: "patient", organisationId: null, membershipId: null }
  ]);
});

test("invalid, expired or missing sessions are rejected before identity lookup", async () => {
  for (const verifySession of [
    async () => { throw new Error("INVALID_TOKEN"); },
    async () => null,
    async () => ({ ...session, expiresAt: "2026-12-29T04:44:59.000Z" }),
    async () => ({ ...session, subject: "" })
  ]) {
    const pool = poolStub();
    const resolver = resolverFor(pool, { verifySession });
    await assert.rejects(resolver.resolve({}), { message: "SESSION_NOT_AUTHENTICATED" });
    assert.equal(pool.calls.length, 0);
  }
});

test("an identity context is rejected after its verified session expires", async () => {
  const pool = poolStub();
  const expiresAt = new Date(Date.now() - 1000).toISOString();
  const resolver = resolverFor(pool, {
    verifySession: async () => ({ ...session, expiresAt }),
    clock: () => new Date(Date.parse(expiresAt) - 1000)
  });
  const identity = await resolver.resolve({});
  const builder = createRouteContextBuilder({
    async requireOrganisationMembership() { throw new Error("SHOULD_NOT_RUN"); },
    async requireFacilityMembership() { throw new Error("SHOULD_NOT_RUN"); }
  });
  assert.throws(
    () => builder.patient(identity),
    { message: "SESSION_NOT_AUTHENTICATED" }
  );
});

test("an identity without an active local person link is not admitted", async () => {
  const pool = poolStub({ personId: null });
  await assert.rejects(
    resolverFor(pool).resolve({}),
    { message: "IDENTITY_NOT_AVAILABLE" }
  );
  assert.equal(pool.calls.length, 1);
});

test("the route context builder rejects fabricated principals", async () => {
  const authoriser = {
    async requireOrganisationMembership() { throw new Error("SHOULD_NOT_RUN"); },
    async requireFacilityMembership() { throw new Error("SHOULD_NOT_RUN"); }
  };
  const builder = createRouteContextBuilder(authoriser);
  assert.throws(
    () => builder.patient({ principal: { personId: "person-001" }, memberships: [] }),
    { message: "VERIFIED_IDENTITY_REQUIRED" }
  );
  await assert.rejects(
    builder.coordinator({ principal: { personId: "person-001" }, memberships: [] }, {
      membershipId: "membership-blood",
      organisationId: "blood-service-001"
    }),
    { message: "VERIFIED_IDENTITY_REQUIRED" }
  );
});

test("route contexts use memberships from the resolved identity and recheck them", async () => {
  const pool = poolStub();
  const identity = await resolverFor(pool).resolve({});
  const authoriserCalls = [];
  const builder = createRouteContextBuilder({
    async requireOrganisationMembership(input) {
      authoriserCalls.push({ type: "organisation", input });
      return {
        personId: input.personId,
        membershipId: input.membershipId,
        organisationId: input.organisationId,
        role: "coordinator"
      };
    },
    async requireFacilityMembership(input) {
      authoriserCalls.push({ type: "facility", input });
      return {
        personId: input.personId,
        membershipId: input.membershipId,
        organisationId: "hospital-001",
        facilityId: input.facilityId,
        role: "hospital_staff"
      };
    }
  });

  assert.deepEqual(builder.patient(identity), { personId: "person-001" });
  const coordinator = await builder.coordinator(identity, {
    membershipId: "membership-blood",
    organisationId: "blood-service-001"
  });
  assert.equal(coordinator.principal, identity.principal);
  assert.equal(coordinator.membershipId, "membership-blood");
  assert.equal(coordinator.organisationId, "blood-service-001");

  const hospital = await builder.hospital(identity, {
    membershipId: "membership-hospital",
    facilityId: "facility-001"
  });
  assert.equal(hospital.facilityId, "facility-001");
  assert.equal(hospital.membershipId, "membership-hospital");
  assert.equal(authoriserCalls.length, 2);
  assert.deepEqual(authoriserCalls.map(call => call.type), ["organisation", "facility"]);

  await assert.rejects(
    builder.coordinator(identity, {
      membershipId: "membership-hospital",
      organisationId: "hospital-001"
    }),
    { message: "MEMBERSHIP_NOT_AUTHORIZED" }
  );
  await assert.rejects(
    builder.hospital(identity, {
      membershipId: "membership-hospital",
      facilityId: "another-facility"
    }),
    { message: "MEMBERSHIP_NOT_AUTHORIZED" }
  );
  assert.equal(authoriserCalls.length, 2);
});

test("the resolver and route builder validate their dependencies", () => {
  assert.throws(
    () => createIdentityContextResolver({ pool: null, verifySession: async () => session }),
    { message: "INVALID_DATABASE_POOL" }
  );
  assert.throws(
    () => createIdentityContextResolver({ pool: poolStub() }),
    { message: "SESSION_VERIFIER_REQUIRED" }
  );
  assert.throws(
    () => createRouteContextBuilder(null),
    { message: "MEMBERSHIP_AUTHORISER_REQUIRED" }
  );
});

test("identity resolver requires a transaction-capable pool for row-level context", () => {
  const queryOnlyPool = {
    async query() {
      return { rows: [] };
    }
  };

  assert.throws(
    () => createIdentityContextResolver({
      pool: queryOnlyPool,
      verifySession: async () => session
    }),
    { message: "INVALID_DATABASE_POOL" }
  );
});

test("authenticated route composition derives identity and strips authority fields from bodies", async () => {
  const pool = poolStub();
  const identityResolver = resolverFor(pool);
  const authoriserCalls = [];
  const contextBuilder = createRouteContextBuilder({
    async requireOrganisationMembership(input) {
      authoriserCalls.push({ type: "organisation", input });
      return {
        personId: input.personId,
        membershipId: input.membershipId,
        organisationId: input.organisationId,
        role: "coordinator"
      };
    },
    async requireFacilityMembership(input) {
      authoriserCalls.push({ type: "facility", input });
      return {
        personId: input.personId,
        membershipId: input.membershipId,
        organisationId: "hospital-001",
        facilityId: input.facilityId,
        role: "hospital_staff"
      };
    }
  });
  const calls = [];
  const routes = createAuthenticatedBloodRoutes({
    identityResolver,
    contextBuilder,
    patientRouter: async (method, url, context) => {
      calls.push({ type: "patient", method, url, context });
      return { status: 201 };
    },
    coordinatorRouter: async (method, url, context) => {
      calls.push({ type: "coordinator", method, url, context });
      return { status: 200 };
    },
    hospitalRouter: async (method, url, context) => {
      calls.push({ type: "hospital", method, url, context });
      return { status: 200 };
    }
  });

  const sessionRequest = {
    headers: { cookie: "session=opaque-value" },
    body: {
      personId: "forged-person",
      membershipId: "forged-membership",
      submissionKey: "submission-001",
      hospitalFacilityId: "facility-001",
      receivingOrganisationId: "blood-service-001"
    }
  };
  assert.equal((await routes.patient("POST", "/api/v1/blood/requests", sessionRequest)).status, 201);
  assert.equal(calls[0].context.personId, "person-001");
  assert.deepEqual(calls[0].context.body, {
    submissionKey: "submission-001",
    hospitalFacilityId: "facility-001",
    receivingOrganisationId: "blood-service-001"
  });

  const coordinatorRequest = {
    ...sessionRequest,
    body: {
      personId: "forged-person",
      membershipId: "forged-membership",
      expectedVersion: 2,
      nextStatus: "coordinating",
      reason: "Follow-up started"
    }
  };
  await routes.coordinator(
    "POST",
    "/api/v1/organisations/current/blood/requests/request-001/transitions",
    coordinatorRequest,
    { membershipId: "membership-blood", organisationId: "blood-service-001" }
  );
  assert.equal(calls[1].context.principal.personId, "person-001");
  assert.equal(calls[1].context.membershipId, "membership-blood");
  assert.equal(calls[1].context.organisationId, "blood-service-001");
  assert.deepEqual(calls[1].context.body, {
    expectedVersion: 2,
    nextStatus: "coordinating",
    reason: "Follow-up started"
  });

  await routes.hospital(
    "GET",
    "/api/v1/facilities/current/blood/requests",
    sessionRequest,
    { membershipId: "membership-hospital", facilityId: "facility-001" }
  );
  assert.equal(calls[2].context.principal.personId, "person-001");
  assert.equal(calls[2].context.membershipId, "membership-hospital");
  assert.equal(calls[2].context.facilityId, "facility-001");
  assert.equal(Object.hasOwn(calls[2].context, "body"), false);
  assert.deepEqual(authoriserCalls.map(call => call.type), ["organisation", "facility"]);
});

test("authenticated route composition refuses unresolved identities before calling routes", async () => {
  const pool = poolStub();
  const identityResolver = resolverFor(pool, {
    verifySession: async () => { throw new Error("BAD_SESSION"); }
  });
  const authoriser = {
    async requireOrganisationMembership() { throw new Error("SHOULD_NOT_RUN"); },
    async requireFacilityMembership() { throw new Error("SHOULD_NOT_RUN"); }
  };
  let called = false;
  const routes = createAuthenticatedBloodRoutes({
    identityResolver,
    contextBuilder: createRouteContextBuilder(authoriser),
    patientRouter: async () => { called = true; },
    coordinatorRouter: async () => { called = true; },
    hospitalRouter: async () => { called = true; }
  });
  const result = await routes.patient("GET", "/api/v1/blood/requests", {});
  assert.deepEqual(result, {
    status: 401,
    body: { error: "AUTHENTICATION_REQUIRED" }
  });
  const account = await routes.me({});
  assert.deepEqual(account, {
    status: 401,
    body: { error: "AUTHENTICATION_REQUIRED" }
  });
  assert.equal(called, false);
});


test("unavailable local identities receive a generic account response", async () => {
  const routes = createAuthenticatedBloodRoutes({
    identityResolver: {
      async resolve() {
        throw new Error("IDENTITY_NOT_AVAILABLE");
      }
    },
    contextBuilder: {
      patient() { throw new Error("SHOULD_NOT_RUN"); },
      async coordinator() { throw new Error("SHOULD_NOT_RUN"); },
      async hospital() { throw new Error("SHOULD_NOT_RUN"); }
    },
    patientRouter: async () => { throw new Error("SHOULD_NOT_RUN"); },
    coordinatorRouter: async () => { throw new Error("SHOULD_NOT_RUN"); },
    hospitalRouter: async () => { throw new Error("SHOULD_NOT_RUN"); }
  });

  assert.deepEqual(await routes.me({}), {
    status: 403,
    body: { error: "ACCOUNT_UNAVAILABLE" }
  });
});

test("public directory route composition does not require a session", async () => {
  let identityCalls = 0;
  let routeContext;
  const routes = createAuthenticatedBloodRoutes({
    identityResolver: {
      async resolve() {
        identityCalls++;
        throw new Error("SHOULD_NOT_RUN");
      }
    },
    contextBuilder: {
      patient() { throw new Error("SHOULD_NOT_RUN"); },
      async coordinator() { throw new Error("SHOULD_NOT_RUN"); },
      async hospital() { throw new Error("SHOULD_NOT_RUN"); }
    },
    patientRouter: async (method, url, context) => {
      routeContext = { method, url, context };
      return { status: 200 };
    },
    coordinatorRouter: async () => ({ status: 200 }),
    hospitalRouter: async () => ({ status: 200 })
  });
  const result = await routes.directory("GET", "/api/v1/directory/facilities");
  assert.equal(result.status, 200);
  assert.equal(identityCalls, 0);
  assert.deepEqual(routeContext, {
    method: "GET",
    url: "/api/v1/directory/facilities",
    context: {}
  });
});


test("the authenticated account summary returns only local person and workspace data", async () => {
  const routes = createAuthenticatedBloodRoutes({
    identityResolver: resolverFor(poolStub()),
    contextBuilder: {
      patient() { return { personId: "unused" }; },
      async coordinator() { return {}; },
      async hospital() { return {}; }
    },
    patientRouter: async () => ({ status: 200 }),
    coordinatorRouter: async () => ({ status: 200 }),
    hospitalRouter: async () => ({ status: 200 })
  });
  const result = await routes.me({});
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.person, { id: "person-001" });
  assert.deepEqual(result.body.memberships.map(item => item.id), [
    "membership-blood",
    "membership-hospital"
  ]);
  assert.deepEqual(result.body.workspaces.map(item => item.type), [
    "patient",
    "blood_coordination",
    "hospital"
  ]);
  assert.equal(Object.hasOwn(result.body, "issuer"), false);
  assert.equal(Object.hasOwn(result.body, "subject"), false);
  assert.equal(Object.hasOwn(result.body, "sessionId"), false);
  assert.equal(Object.hasOwn(result.body.person, "sessionId"), false);
});

