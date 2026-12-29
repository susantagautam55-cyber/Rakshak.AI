import test from "node:test";
import assert from "node:assert/strict";
import { createMembershipAuthoriser } from "../src/platform/membership-authoriser.js";

const now = new Date("2026-12-29T04:45:00.000Z");

function poolStub(rows = []) {
  const calls = [];
  return {
    calls,
    async query(query, values) {
      calls.push({ query, values });
      return { rows };
    }
  };
}

test("organisation membership requires the current person, organisation, active status, role and validity window", async () => {
  const pool = poolStub([{
    membership_id: "membership-1",
    person_id: "person-1",
    organisation_id: "organisation-1",
    role: "coordinator"
  }]);
  const authoriser = createMembershipAuthoriser(pool, { clock: () => now });

  const result = await authoriser.requireOrganisationMembership({
    personId: "person-1",
    membershipId: "membership-1",
    organisationId: "organisation-1",
    allowedRoles: ["coordinator"]
  });

  assert.deepEqual(result, {
    membershipId: "membership-1",
    personId: "person-1",
    organisationId: "organisation-1",
    role: "coordinator"
  });
  assert.match(pool.calls[0].query, /membership\.person_id = \$2/);
  assert.match(pool.calls[0].query, /membership\.organisation_id = \$3/);
  assert.match(pool.calls[0].query, /membership\.status = 'active'/);
  assert.match(pool.calls[0].query, /organisation\.status = 'active'/);
  assert.match(pool.calls[0].query, /membership\.role = ANY\(\$4::text\[\]\)/);
  assert.match(pool.calls[0].query, /membership\.starts_at <= \$5::timestamptz/);
  assert.match(pool.calls[0].query, /membership\.ends_at > \$5::timestamptz/);
  assert.deepEqual(pool.calls[0].values, [
    "membership-1",
    "person-1",
    "organisation-1",
    ["coordinator"],
    now.toISOString()
  ]);
});

test("facility membership must belong to the selected active facility and organisation", async () => {
  const pool = poolStub([{
    membership_id: "membership-2",
    person_id: "person-2",
    organisation_id: "hospital-1",
    role: "hospital_staff",
    facility_id: "facility-1"
  }]);
  const authoriser = createMembershipAuthoriser(pool, { clock: () => now });

  const result = await authoriser.requireFacilityMembership({
    personId: "person-2",
    membershipId: "membership-2",
    facilityId: "facility-1",
    allowedRoles: ["hospital_staff"]
  });

  assert.equal(result.facilityId, "facility-1");
  assert.match(pool.calls[0].query, /JOIN directory\.facility AS facility/);
  assert.match(pool.calls[0].query, /facility\.organisation_id = organisation\.id/);
  assert.match(pool.calls[0].query, /facility\.status = 'active'/);
});

test("missing, inactive, expired or incorrectly scoped memberships are denied", async () => {
  const pool = poolStub([]);
  const authoriser = createMembershipAuthoriser(pool, { clock: () => now });

  await assert.rejects(
    authoriser.requireOrganisationMembership({
      personId: "person-1",
      membershipId: "membership-1",
      organisationId: "other-organisation",
      allowedRoles: ["coordinator"]
    }),
    { message: "MEMBERSHIP_NOT_AUTHORIZED" }
  );
});

test("invalid contexts and role lists are rejected before querying", async () => {
  const pool = poolStub([]);
  const authoriser = createMembershipAuthoriser(pool, { clock: () => now });

  await assert.rejects(
    authoriser.requireOrganisationMembership({
      personId: "",
      membershipId: "membership-1",
      organisationId: "organisation-1",
      allowedRoles: ["coordinator"]
    }),
    { message: "INVALID_MEMBERSHIP_CONTEXT" }
  );
  await assert.rejects(
    authoriser.requireOrganisationMembership({
      personId: "person-1",
      membershipId: "membership-1",
      organisationId: "organisation-1",
      allowedRoles: []
    }),
    { message: "INVALID_ALLOWED_ROLES" }
  );
  assert.equal(pool.calls.length, 0);
});

test("invalid database pools and clocks are rejected", async () => {
  assert.throws(() => createMembershipAuthoriser(null), { message: "INVALID_DATABASE_POOL" });
  assert.throws(() => createMembershipAuthoriser(poolStub(), { clock: 1 }), { message: "INVALID_CLOCK" });
  await assert.rejects(
    createMembershipAuthoriser(poolStub(), { clock: () => "not-a-date" })
      .requireOrganisationMembership({
        personId: "person-1",
        membershipId: "membership-1",
        organisationId: "organisation-1",
        allowedRoles: ["coordinator"]
      }),
    { message: "INVALID_AUTHORIZATION_TIME" }
  );
});
