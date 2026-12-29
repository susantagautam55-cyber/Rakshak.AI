import test from "node:test";
import assert from "node:assert/strict";
import {
  createIdentityContextResolver,
  isVerifiedPrincipal
} from "../src/platform/identity-context.js";
import { createRouteContextBuilder } from "../src/platform/route-context-builder.js";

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
      if (sql.includes("FROM platform.identity_link")) {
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

  const identityQuery = pool.calls.find(call => call.sql.includes("FROM platform.identity_link"));
  assert.deepEqual(identityQuery.values, [session.issuer, session.subject]);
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

test("an authenticated identity without a local person link is not admitted", async () => {
  const pool = poolStub({ personId: null });
  await assert.rejects(
    resolverFor(pool).resolve({}),
    { message: "IDENTITY_NOT_LINKED" }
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
