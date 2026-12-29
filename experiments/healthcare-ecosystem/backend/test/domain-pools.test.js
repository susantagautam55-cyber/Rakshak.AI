import test from "node:test";
import assert from "node:assert/strict";
import {
  closeDomainPools, createDomainPools, createMigrationPools
} from "../src/storage/domain-pools.js";
import { createHealthcareDomainServices } from "../src/platform/domain-services.js";

class FakePool {
  static created = [];
  constructor(options) {
    this.options = options;
    this.ended = false;
    FakePool.created.push(this);
  }
  async end() { this.ended = true; }
}

function environment(overrides = {}) {
  return {
    RAKSHAK_IDENTITY_DATABASE_URL: "postgres://identity:secret@localhost:5432/rakshak_identity",
    RAKSHAK_ORGANISATION_DATABASE_URL: "postgres://organisation:secret@localhost:5432/rakshak_organisation",
    RAKSHAK_BLOOD_PATIENT_DATABASE_URL: "postgres://blood_patient:one@localhost:5432/rakshak_blood",
    RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL: "postgres://blood_coordinator:two@localhost:5432/rakshak_blood",
    RAKSHAK_BLOOD_HOSPITAL_DATABASE_URL: "postgres://blood_hospital:three@localhost:5432/rakshak_blood",
    ...overrides
  };
}

test("domain pool factory creates separate domain and workload pools", async () => {
  FakePool.created = [];
  const pools = createDomainPools({ env: environment(), PoolClass: FakePool });
  assert.deepEqual(Object.keys(pools), [
    "identity", "organisation", "bloodPatient", "bloodCoordinator", "bloodHospital"
  ]);
  assert.equal(new Set(Object.values(pools)).size, 5);
  assert.deepEqual(FakePool.created.map(pool => pool.options.application_name), [
    "rakshak-identity", "rakshak-organisation", "rakshak-blood-patient",
    "rakshak-blood-coordinator", "rakshak-blood-hospital"
  ]);
  await closeDomainPools(pools);
  assert.equal(FakePool.created.every(pool => pool.ended), true);
});

test("domain pool factory rejects identity and organisation sharing a database", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_ORGANISATION_DATABASE_URL:
        "postgres://another:credential@localhost:5432/rakshak_identity"
    }),
    PoolClass: FakePool
  }), /DOMAIN_DATABASES_MUST_BE_DISTINCT/);
});

test("blood workload pools reject a shared login", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL:
        "postgres://blood_patient:other@localhost:5432/rakshak_blood"
    }),
    PoolClass: FakePool
  }), /BLOOD_RUNTIME_LOGINS_MUST_BE_DISTINCT/);
});

test("blood workload pools must point to the same blood database", () => {
  assert.throws(() => createDomainPools({
    env: environment({
      RAKSHAK_BLOOD_HOSPITAL_DATABASE_URL:
        "postgres://blood_hospital:three@localhost:5432/other_blood"
    }),
    PoolClass: FakePool
  }), /BLOOD_RUNTIME_DATABASE_MISMATCH/);
});

test("runtime pool factory rejects a missing workload URL", () => {
  assert.throws(() => createDomainPools({
    env: environment({ RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL: "" }),
    PoolClass: FakePool
  }), /MISSING_DATABASE_CONFIGURATION/);
});

test("migration pool factory uses three elevated domain identities", async () => {
  FakePool.created = [];
  const pools = createMigrationPools({
    env: {
      RAKSHAK_IDENTITY_MIGRATION_DATABASE_URL: "postgres://identity_migration:secret@localhost:5432/rakshak_identity",
      RAKSHAK_ORGANISATION_MIGRATION_DATABASE_URL: "postgres://organisation_migration:secret@localhost:5432/rakshak_organisation",
      RAKSHAK_BLOOD_MIGRATION_DATABASE_URL: "postgres://blood_migration:secret@localhost:5432/rakshak_blood"
    },
    PoolClass: FakePool
  });
  assert.deepEqual(Object.keys(pools), ["identity", "organisation", "blood"]);
  await closeDomainPools(pools);
  assert.equal(FakePool.created.every(pool => pool.ended), true);
});

test("domain services reject a shared pool across security boundaries", () => {
  const shared = { query() {}, connect() {} };
  assert.throws(() => createHealthcareDomainServices({
    pools: {
      identity: shared,
      organisation: shared,
      bloodPatient: shared,
      bloodCoordinator: shared,
      bloodHospital: shared
    },
    verifySession: async () => ({})
  }), /DOMAIN_RUNTIME_POOLS_MUST_BE_DISTINCT/);
});
